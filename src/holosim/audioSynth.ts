import { getPitchDimensions } from './pitchConfig';
import { evaluateScenarioFrame, SCENARIO_DURATIONS } from './scenarios';
import { applyScriptDirectivesToFrame, parseDirectorScript } from './scriptDirector';
import {
  HoloAudioEventKind,
  HoloPitchFormat,
  HoloScenarioId,
  ImportedFormation,
  ScenarioFrame,
} from './types';

export interface ScheduledAudioEvent {
  timeSec: number;
  kind: HoloAudioEventKind;
  intensity: number;
}

export interface UploadedVoiceoverInfo {
  name: string;
  durationSec: number;
}

export interface AudioTimelineOptions {
  scenarioId: HoloScenarioId;
  pitchFormat: HoloPitchFormat;
  multiverseEnabled: boolean;
  decisionTimerEnabled: boolean;
  customFormation: ImportedFormation | null;
  activeScriptText: string;
  scriptActive: boolean;
  voiceoverBuffer?: AudioBuffer | null;
}

/**
 * Create deterministic white-noise AudioBuffer (seeded LCG — zero randomness drift between live & WAV export).
 */
function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number, seed = 734219): AudioBuffer {
  const length = Math.max(64, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let s = seed >>> 0;
  for (let i = 0; i < length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    data[i] = (s / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

/**
 * Shared procedural Web Audio synthesizer primitive used identically by BOTH
 * live AudioContext playback (dual-routed to speakers + MediaStreamAudioDestinationNode)
 * and OfflineAudioContext WAV export for CapCut.
 */
export function scheduleProceduralSfx(
  ctx: BaseAudioContext,
  destination: AudioNode,
  kind: HoloAudioEventKind,
  atTime: number,
  intensity = 1.0,
): void {
  const t = Math.max(ctx.currentTime, atTime);
  const vol = Math.max(0.15, Math.min(1.25, intensity));

  switch (kind) {
    case 'pass': {
      // Ball Pass / Touch: tight low-pass leather thud (140Hz -> 48Hz) + short noise transient
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.085);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.36 * vol, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + 0.12);

      // Short leather slap transient
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBuffer(ctx, 0.045, 11021);
      const nFilt = ctx.createBiquadFilter();
      nFilt.type = 'bandpass';
      nFilt.frequency.setValueAtTime(920, t);
      nFilt.Q.setValueAtTime(1.4, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.20 * vol, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      nSrc.connect(nFilt);
      nFilt.connect(nGain);
      nGain.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'strike': {
      // Powerful Shot: heavy punchy kick boom (180Hz -> 36Hz) + sharp air crack
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.15);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.55 * vol, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + 0.2);

      // Sub punch body
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(92, t);
      sub.frequency.exponentialRampToValueAtTime(32, t + 0.16);
      subGain.gain.setValueAtTime(0.32 * vol, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      sub.connect(subGain);
      subGain.connect(destination);
      sub.start(t);
      sub.stop(t + 0.18);

      // Sharp air crack transient
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBuffer(ctx, 0.09, 22419);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1350, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.34 * vol, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      nSrc.connect(hp);
      hp.connect(nGain);
      nGain.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'freeze_drop': {
      // Bullet-Time Freeze: cinematic sub-bass impact drop (90Hz -> 28Hz)
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(90, t);
      sub.frequency.exponentialRampToValueAtTime(28, t + 0.58);
      subGain.gain.setValueAtTime(0.001, t);
      subGain.gain.linearRampToValueAtTime(0.46 * vol, t + 0.018);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
      sub.connect(subGain);
      subGain.connect(destination);
      sub.start(t);
      sub.stop(t + 0.7);

      // Crisp dark metallic shimmer ping on freeze lock
      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(620, t);
      ping.frequency.exponentialRampToValueAtTime(220, t + 0.24);
      pingGain.gain.setValueAtTime(0.11 * vol, t);
      pingGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      ping.connect(pingGain);
      pingGain.connect(destination);
      ping.start(t);
      ping.stop(t + 0.27);
      break;
    }

    case 'crane_swoosh': {
      // Smooth filtered swoosh riser during X-Ray camera crane transition
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBuffer(ctx, 0.85, 33881);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(2.6, t);
      bp.frequency.setValueAtTime(220, t);
      bp.frequency.exponentialRampToValueAtTime(1450, t + 0.42);
      bp.frequency.exponentialRampToValueAtTime(340, t + 0.82);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22 * vol, t + 0.32);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.84);

      nSrc.connect(bp);
      bp.connect(gain);
      gain.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'tick': {
      // Crisp metallic tick per countdown beat (1000Hz short pulse + harmonic click)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1000, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16 * vol, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + 0.06);

      const click = ctx.createOscillator();
      const clickGain = ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(2400, t);
      clickGain.gain.setValueAtTime(0.07 * vol, t);
      clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
      click.connect(clickGain);
      clickGain.connect(destination);
      click.start(t);
      click.stop(t + 0.025);
      break;
    }

    case 'heartbeat': {
      // Subtle low heartbeat double-thump (lub-dub) during FPV Tunnel Vision pressure
      const offsets = [0, 0.16];
      const amps = [0.24 * vol, 0.16 * vol];
      for (let i = 0; i < offsets.length; i++) {
        const start = t + offsets[i]!;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i === 0 ? 64 : 56, start);
        osc.frequency.exponentialRampToValueAtTime(34, start + 0.12);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(amps[i]!, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
        osc.connect(gain);
        gain.connect(destination);
        osc.start(start);
        osc.stop(start + 0.15);
      }
      break;
    }

    case 'net': {
      // Filtered white-noise net swish on goals
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBuffer(ctx, 0.34, 44917);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650, t);
      bp.frequency.exponentialRampToValueAtTime(760, t + 0.3);
      bp.Q.setValueAtTime(1.1, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.32 * vol, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.33);

      nSrc.connect(bp);
      bp.connect(gain);
      gain.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'woodwork': {
      // Metallic resonant clang on post/crossbar rebounds
      const freqs = [530, 1175, 1890];
      const gains = [0.26, 0.14, 0.07];
      for (let i = 0; i < freqs.length; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freqs[i]!, t);
        osc.frequency.exponentialRampToValueAtTime(freqs[i]! * 0.94, t + 0.32);
        gain.gain.setValueAtTime(gains[i]! * vol, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + (0.34 - i * 0.06));
        osc.connect(gain);
        gain.connect(destination);
        osc.start(t);
        osc.stop(t + 0.35);
      }
      break;
    }

    case 'whistle': {
      // Crisp referee pea-whistle on scenario start/end
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2860, t);
      lfo.frequency.setValueAtTime(36, t);
      lfoGain.gain.setValueAtTime(92, t);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14 * vol, t + 0.025);
      gain.gain.setValueAtTime(0.12 * vol, t + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.36);
      lfo.stop(t + 0.36);
      break;
    }

    case 'alert_hit': {
      // Sharp dramatic alert hit / impact thud at 0.1s (Beat 1 Hook)
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(165, t);
      sub.frequency.exponentialRampToValueAtTime(34, t + 0.24);
      subGain.gain.setValueAtTime(0.001, t);
      subGain.gain.linearRampToValueAtTime(0.58 * vol, t + 0.008);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      sub.connect(subGain);
      subGain.connect(destination);
      sub.start(t);
      sub.stop(t + 0.30);

      // Tense metallic alert transient
      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'sawtooth';
      ping.frequency.setValueAtTime(740, t);
      ping.frequency.exponentialRampToValueAtTime(390, t + 0.16);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, t);
      bp.Q.setValueAtTime(2.0, t);
      pingGain.gain.setValueAtTime(0.18 * vol, t);
      pingGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      ping.connect(bp);
      bp.connect(pingGain);
      pingGain.connect(destination);
      ping.start(t);
      ping.stop(t + 0.20);
      break;
    }

    case 'error_buzzer': {
      // Classic crisp Error Buzzer (220Hz -> 150Hz double-buzz) synced to 5.2s steal
      const pulses: Array<{ offset: number; freq: number; dur: number }> = [
        { offset: 0.0, freq: 220, dur: 0.14 },
        { offset: 0.165, freq: 150, dur: 0.22 },
      ];
      for (const p of pulses) {
        const st = t + p.offset;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc1.type = 'sawtooth';
        osc2.type = 'square';
        osc1.frequency.setValueAtTime(p.freq, st);
        osc2.frequency.setValueAtTime(p.freq * 1.015, st);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(980, st);
        gain.gain.setValueAtTime(0.001, st);
        gain.gain.linearRampToValueAtTime(0.24 * vol, st + 0.008);
        gain.gain.setValueAtTime(0.21 * vol, st + p.dur - 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, st + p.dur);
        osc1.connect(lp);
        osc2.connect(lp);
        lp.connect(gain);
        gain.connect(destination);
        osc1.start(st);
        osc2.start(st);
        osc1.stop(st + p.dur + 0.015);
        osc2.stop(st + p.dur + 0.015);
      }
      break;
    }

    case 'rewind_zip': {
      // Snappy 0.35s golden tape rewind zip at 8.0s
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, t);
      osc.frequency.exponentialRampToValueAtTime(1780, t + 0.19);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.35);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(960, t);
      bp.Q.setValueAtTime(1.8, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24 * vol, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + 0.37);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBuffer(ctx, 0.34, 51923);
      const nBp = ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.setValueAtTime(600, t);
      nBp.frequency.exponentialRampToValueAtTime(2800, t + 0.2);
      nBp.Q.setValueAtTime(2.2, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.16 * vol, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.33);
      nSrc.connect(nBp);
      nBp.connect(nGain);
      nGain.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'swoosh': {
      // Strong punchy cinematic swoosh (9.5s half-turn, 12.0s zoom, 14.5s lanes)
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBuffer(ctx, 0.42, 62317);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.9, t);
      bp.frequency.setValueAtTime(240, t);
      bp.frequency.exponentialRampToValueAtTime(2200, t + 0.16);
      bp.frequency.exponentialRampToValueAtTime(380, t + 0.40);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.32 * vol, t + 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.41);
      nSrc.connect(bp);
      bp.connect(gain);
      gain.connect(destination);
      nSrc.start(t);

      // Subtle low body punch under swoosh
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(115, t);
      sub.frequency.exponentialRampToValueAtTime(42, t + 0.18);
      subGain.gain.setValueAtTime(0.18 * vol, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
      sub.connect(subGain);
      subGain.connect(destination);
      sub.start(t);
      sub.stop(t + 0.21);
      break;
    }

    case 'cta_chime': {
      // Clean upbeat notification chime / pop at 24.2s synced to Save Bookmark icon
      const notes = [
        { offset: 0.0, freq: 587.33, dur: 0.18, amp: 0.20 }, // D5
        { offset: 0.09, freq: 880.0, dur: 0.24, amp: 0.22 }, // A5
        { offset: 0.18, freq: 1174.66, dur: 0.36, amp: 0.24 }, // D6
      ];
      for (const n of notes) {
        const st = t + n.offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, st);
        gain.gain.setValueAtTime(0.001, st);
        gain.gain.linearRampToValueAtTime(n.amp * vol, st + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, st + n.dur);
        osc.connect(gain);
        gain.connect(destination);
        osc.start(st);
        osc.stop(st + n.dur + 0.02);
      }
      break;
    }
  }
}

/**
 * Stateful frame-to-frame tactical audio event detector.
 * Shared identically between live real-time playback and deterministic offline WAV rendering!
 */
export class TacticalAudioEventTracker {
  private lastSimTime = -1;
  private lastBallSpeed = 0;
  private wasFrozen = false;
  private wasCraneRising = false;
  private wasNetActive = false;
  private wasWoodworkActive = false;
  private lastTickBucket = -1;
  private lastHeartbeatTime = -10;
  private playedStartWhistle = false;
  private playedEndWhistle = false;
  private lastCueTimes: Partial<Record<HoloAudioEventKind, number>> = {};

  public reset(): void {
    this.lastSimTime = -1;
    this.lastBallSpeed = 0;
    this.wasFrozen = false;
    this.wasCraneRising = false;
    this.wasNetActive = false;
    this.wasWoodworkActive = false;
    this.lastTickBucket = -1;
    this.lastHeartbeatTime = -10;
    this.playedStartWhistle = false;
    this.playedEndWhistle = false;
    this.lastCueTimes = {};
  }

  private canFire(kind: HoloAudioEventKind, simTime: number, cooldownSec: number): boolean {
    const prev = this.lastCueTimes[kind];
    if (prev !== undefined && Math.abs(simTime - prev) < cooldownSec) return false;
    this.lastCueTimes[kind] = simTime;
    return true;
  }

  public detectFrameEvents(frame: ScenarioFrame): ScheduledAudioEvent[] {
    const t = frame.simTime;
    const events: ScheduledAudioEvent[] = [];

    // Reset state cleanly on timeline loop or seek backwards
    if (this.lastSimTime >= 0 && t < this.lastSimTime - 0.15) {
      this.reset();
    }
    this.lastSimTime = t;

    const push = (kind: HoloAudioEventKind, cooldown: number, intensity = 1.0) => {
      if (this.canFire(kind, t, cooldown)) {
        events.push({ timeSec: t, kind, intensity });
      }
    };

    // 1. Scenario start / end referee whistle (skipped on narrative Magic Half-Turn Reels timeline)
    const isMagicTimeline = Boolean(frame.magicOverlay);
    if (!isMagicTimeline && !this.playedStartWhistle && t >= 0.02 && t <= 0.35) {
      this.playedStartWhistle = true;
      push('whistle', 1.0, 0.85);
    }
    if (!isMagicTimeline && !this.playedEndWhistle && frame.duration > 3 && t >= frame.duration - 0.38) {
      this.playedEndWhistle = true;
      push('whistle', 1.0, 0.9);
    }

    // 2. Explicit frame.soundCue from scenario / script
    if (frame.soundCue !== 'none') {
      if (frame.soundCue === 'strike') {
        const bSpd = Math.hypot(frame.ball.velocity.x, frame.ball.velocity.y, frame.ball.velocity.z);
        push(bSpd > 15 || frame.ball.inFlight ? 'strike' : 'pass', 0.22, 1.0);
      } else if (frame.soundCue === 'net') {
        push('net', 0.45, 1.0);
      } else if (frame.soundCue === 'woodwork') {
        push('woodwork', 0.35, 1.0);
      } else if (frame.soundCue === 'whistle') {
        push('whistle', 0.9, 0.95);
      } else if (frame.soundCue === 'tick') {
        push('tick', 0.26, 0.9);
      } else if (frame.soundCue === 'alert_hit') {
        push('alert_hit', 0.8, 1.0);
      } else if (frame.soundCue === 'error_buzzer') {
        push('error_buzzer', 0.8, 1.0);
      } else if (frame.soundCue === 'rewind_zip') {
        push('rewind_zip', 0.6, 1.0);
      } else if (frame.soundCue === 'swoosh') {
        push('swoosh', 0.55, 1.0);
      } else if (frame.soundCue === 'cta_chime') {
        push('cta_chime', 0.9, 1.0);
      }
    }

    // 3. Ball speed jump detection (automatically catches every crisp ground pass & heavy shot!)
    const ballSpeed = Math.hypot(frame.ball.velocity.x, frame.ball.velocity.y, frame.ball.velocity.z);
    const speedJump = ballSpeed - this.lastBallSpeed;
    if (speedJump > 9.5 || (ballSpeed > 18 && this.lastBallSpeed < 11)) {
      push('strike', 0.25, 1.0);
    } else if (speedJump > 3.6 && ballSpeed > 4.5) {
      push('pass', 0.22, 0.9);
    }
    this.lastBallSpeed = ballSpeed;

    // 4. Bullet-Time Freeze sub-bass drop & X-Ray crane swoosh riser
    const isFrozenNow = frame.timeScaleOverride === 0.0 || frame.calloutBadge === 'bulletTime';
    if (isFrozenNow && !this.wasFrozen) {
      push('freeze_drop', 0.8, 1.0);
      push('crane_swoosh', 0.9, 0.95);
    }
    this.wasFrozen = isFrozenNow;

    const craneProg = frame.autoCamera.craneProgress ?? 0;
    const isCraneRisingNow = craneProg > 0.08 && craneProg < 0.92;
    if (isCraneRisingNow && !this.wasCraneRising) {
      push('crane_swoosh', 0.9, 0.9);
    }
    this.wasCraneRising = isCraneRisingNow;

    // 5. Decision Countdown ticks (every 0.5s beat)
    if (frame.countdown && frame.countdown.active) {
      const bucket = Math.floor(frame.countdown.remainingSec * 2);
      if (bucket !== this.lastTickBucket && bucket >= 0) {
        this.lastTickBucket = bucket;
        push('tick', 0.24, 0.95);
      }
    } else {
      this.lastTickBucket = -1;
    }

    // 6. FPV Tunnel Vision pressure heartbeat
    if (frame.tunnelVisionIntensity > 0.16 && t - this.lastHeartbeatTime >= 0.65) {
      this.lastHeartbeatTime = t;
      push('heartbeat', 0.55, Math.min(1.0, 0.55 + frame.tunnelVisionIntensity * 0.5));
    }

    // 7. Goal net ripple & woodwork impact edge detection
    const netActive = Boolean(frame.netRipple?.active);
    if (netActive && !this.wasNetActive) {
      push('net', 0.45, 1.0);
    }
    this.wasNetActive = netActive;

    const woodActive = Boolean(frame.woodwork?.active);
    if (woodActive && !this.wasWoodworkActive) {
      push('woodwork', 0.35, 1.0);
    }
    this.wasWoodworkActive = woodActive;

    return events;
  }
}

/**
 * Pure deterministic collector of all procedural audio events across a full scenario duration.
 * Used for offline WAV rendering and unit-tested cleanly in Node.
 */
export function collectScenarioAudioTimeline(opts: AudioTimelineOptions): {
  durationSec: number;
  events: ScheduledAudioEvent[];
} {
  const durationSec = SCENARIO_DURATIONS[opts.scenarioId];
  const parsedScript = parseDirectorScript(opts.activeScriptText);
  const dims = getPitchDimensions(opts.pitchFormat);
  const tracker = new TacticalAudioEventTracker();
  const events: ScheduledAudioEvent[] = [];

  const dt = 1 / 60;
  for (let t = 0; t <= durationSec + 1e-4; t += dt) {
    const simTime = Math.min(durationSec, t);
    const base = evaluateScenarioFrame({
      scenarioId: opts.scenarioId,
      pitchFormat: opts.pitchFormat,
      simTime,
      multiverseEnabled: opts.multiverseEnabled,
      decisionTimerEnabled: opts.decisionTimerEnabled,
      customFormation: opts.customFormation,
    });
    const frame =
      opts.scriptActive && parsedScript.valid && parsedScript.commands.length > 0
        ? applyScriptDirectivesToFrame(base, parsedScript, dims, {
            multiverseEnabled: opts.multiverseEnabled,
            decisionTimerEnabled: opts.decisionTimerEnabled,
          })
        : base;

    const frameEvents = tracker.detectFrameEvents(frame);
    for (const ev of frameEvents) {
      events.push(ev);
    }
  }

  return { durationSec, events };
}

/**
 * Pure 16-bit Stereo PCM RIFF/WAVE encoder (works in both Browser and Node unit tests).
 */
export function encodePcmToWavBytes(
  leftChannel: Float32Array,
  rightChannel: Float32Array,
  sampleRate = 48000,
): Uint8Array<ArrayBuffer> {
  const numChannels = 2;
  const numFrames = Math.min(leftChannel.length, rightChannel.length);
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, leftChannel[i] ?? 0));
    const r = Math.max(-1, Math.min(1, rightChannel[i] ?? 0));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Uint8Array(buffer);
}

/**
 * Offline render the complete procedural SFX soundtrack for the active scenario & script into a clean WAV Blob.
 */
export async function renderScenarioAudioWavBlob(opts: AudioTimelineOptions): Promise<Blob> {
  const { durationSec, events } = collectScenarioAudioTimeline(opts);
  const sampleRate = 48000;
  const totalSamples = Math.max(sampleRate, Math.ceil((durationSec + 0.6) * sampleRate));

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;

  if (!OfflineCtx) {
    // Graceful silence fallback if OfflineAudioContext is unavailable
    const empty = new Float32Array(sampleRate);
    return new Blob([encodePcmToWavBytes(empty, empty, sampleRate)], { type: 'audio/wav' });
  }

  const offlineCtx = new OfflineCtx(2, totalSamples, sampleRate);
  const sfxMaster = offlineCtx.createGain();
  // Exact mix spec: voiceover gain = 1.0, SFX gain = 0.45 when AI voiceover is loaded so SFX never drown out speech
  sfxMaster.gain.value = opts.voiceoverBuffer ? 0.45 : 0.88;
  sfxMaster.connect(offlineCtx.destination);

  for (const ev of events) {
    scheduleProceduralSfx(offlineCtx, sfxMaster, ev.kind, ev.timeSec, ev.intensity);
  }

  if (opts.voiceoverBuffer) {
    const voSrc = offlineCtx.createBufferSource();
    voSrc.buffer = opts.voiceoverBuffer;
    const voGain = offlineCtx.createGain();
    voGain.gain.value = 1.0;
    voSrc.connect(voGain);
    voGain.connect(offlineCtx.destination);
    voSrc.start(0);
  }

  const rendered = await offlineCtx.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;
  const wavBytes = encodePcmToWavBytes(left, right, rendered.sampleRate);
  return new Blob([wavBytes], { type: 'audio/wav' });
}

/**
 * Live Web Audio API Procedural Sound Director + AI Voiceover Mixer for HoloSim 3D.
 * Routes synthesized SFX (gain 0.45 when voiceover loaded, 0.85 otherwise) AND uploaded
 * MP3/WAV AI Voiceover (gain 1.0) simultaneously to `audioCtx.destination` AND a
 * `MediaStreamAudioDestinationNode` for seamless audio+video muxing via MediaRecorder.
 */
export class HoloSimAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceoverGain: GainNode | null = null;
  private mediaStreamDest: MediaStreamAudioDestinationNode | null = null;
  private enabled = false;
  private voiceoverBuffer: AudioBuffer | null = null;
  private voiceoverInfo: UploadedVoiceoverInfo | null = null;
  private activeVoiceoverSource: AudioBufferSourceNode | null = null;
  private readonly tracker = new TacticalAudioEventTracker();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.voiceoverBuffer ? 0.45 : 0.85;
      this.sfxGain.connect(this.masterGain);

      this.voiceoverGain = this.ctx.createGain();
      this.voiceoverGain.gain.value = 1.0;
      this.voiceoverGain.connect(this.masterGain);

      this.masterGain.connect(this.ctx.destination);
      if (typeof this.ctx.createMediaStreamDestination === 'function') {
        this.mediaStreamDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.mediaStreamDest);
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private updateMixGains(): void {
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.voiceoverBuffer ? 0.45 : 0.85;
    }
    if (this.voiceoverGain) {
      this.voiceoverGain.gain.value = 1.0;
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.ensureContext();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public resetTimeline(): void {
    this.tracker.reset();
  }

  public async loadVoiceoverFile(file: File): Promise<UploadedVoiceoverInfo> {
    const ctx = this.ensureContext();
    if (!ctx) {
      throw new Error('Web Audio API unavailable');
    }
    const raw = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(raw.slice(0));
    this.stopVoiceover();
    this.voiceoverBuffer = decoded;
    this.voiceoverInfo = {
      name: file.name,
      durationSec: Number(decoded.duration.toFixed(2)),
    };
    this.updateMixGains();
    return this.voiceoverInfo;
  }

  public clearVoiceover(): void {
    this.stopVoiceover();
    this.voiceoverBuffer = null;
    this.voiceoverInfo = null;
    this.updateMixGains();
  }

  public getVoiceoverInfo(): UploadedVoiceoverInfo | null {
    return this.voiceoverInfo;
  }

  public getVoiceoverBuffer(): AudioBuffer | null {
    return this.voiceoverBuffer;
  }

  public hasVoiceover(): boolean {
    return this.voiceoverBuffer !== null;
  }

  public startVoiceoverAt(offsetSec: number): void {
    if (!this.voiceoverBuffer) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceoverGain) return;
    this.stopVoiceover();
    const clampedOffset = Math.max(0, offsetSec);
    if (clampedOffset >= this.voiceoverBuffer.duration - 0.05) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.voiceoverBuffer;
      src.connect(this.voiceoverGain);
      src.start(ctx.currentTime, clampedOffset);
      this.activeVoiceoverSource = src;
    } catch {
      // Ignore Web Audio source start race in restricted contexts
    }
  }

  public stopVoiceover(): void {
    if (this.activeVoiceoverSource) {
      try {
        this.activeVoiceoverSource.stop();
        this.activeVoiceoverSource.disconnect();
      } catch {
        // Already stopped
      }
      this.activeVoiceoverSource = null;
    }
  }

  /**
   * Play a crisp feedback sound when the user activates Audio SFX so they confirm live audio immediately.
   */
  public playActivationConfirm(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    scheduleProceduralSfx(ctx, this.sfxGain, 'pass', ctx.currentTime, 0.75);
  }

  /**
   * Expose the live MediaStreamAudioDestinationNode stream for direct video muxing
   * whenever either SFX is enabled OR an AI Voiceover file is loaded.
   */
  public getMediaStream(): MediaStream | null {
    if (!this.enabled && !this.voiceoverBuffer) return null;
    this.ensureContext();
    return this.mediaStreamDest ? this.mediaStreamDest.stream : null;
  }

  /**
   * Sync every simulation frame to the procedural Sound Director.
   */
  public syncFrame(frame: ScenarioFrame): void {
    if (!this.enabled) return;
    const events = this.tracker.detectFrameEvents(frame);
    if (events.length === 0) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    for (const ev of events) {
      try {
        scheduleProceduralSfx(ctx, this.sfxGain, ev.kind, now, ev.intensity);
      } catch {
        // Ignore scheduling errors in restricted audio contexts
      }
    }
  }

  public dispose(): void {
    this.stopVoiceover();
    this.tracker.reset();
    this.voiceoverBuffer = null;
    this.voiceoverInfo = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.voiceoverGain = null;
      this.mediaStreamDest = null;
    }
  }
}
