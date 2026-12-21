import { Animation } from '@babylonjs/core/Animations/animation';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { getDefaultContactEventsForClip } from './animationLibrary';
import { classifyAnimationClipName, getReferenceSpeedForState } from './assetValidation';
import { computeNormalizedBlendWeights } from './blendMath';
import { computeCadenceSpeedRatio } from './retargetingMath';
import { sanitizeSimulationDeltaSeconds } from './simulationTime';
import {
  AnimationCategory,
  AnimationClipInfo,
  AnimationContactEvent,
  AnimationControllerState,
  AnimationOriginType,
  ClipProvenanceMetadata,
  HumanLocomotionState,
  FootballOneShotState,
  ShotTechniqueOneShotState,
  isShotTechniqueOneShotState,
} from './types';

export { computeNormalizedBlendWeights };

export interface BlendWeightEntry {
  name: string;
  weight: number;
}

export type AnimationContactEventListener = (
  event: AnimationContactEvent,
  clipName: string
) => void;

const SHOT_TECHNIQUE_TIMING: Readonly<Record<ShotTechniqueOneShotState, {
  durationSec: number;
  contactNormalizedTime: number;
}>> = {
  power_shot: { durationSec: 0.82, contactNormalizedTime: 0.27 },
  finesse_shot: { durationSec: 0.78, contactNormalizedTime: 0.32 },
  volley_shot: { durationSec: 0.76, contactNormalizedTime: 0.34 },
  chip_shot: { durationSec: 0.74, contactNormalizedTime: 0.34 },
  dipping_shot: { durationSec: 0.82, contactNormalizedTime: 0.32 },
  penalty_shot: { durationSec: 0.88, contactNormalizedTime: 0.28 },
  free_kick_shot: { durationSec: 0.90, contactNormalizedTime: 0.32 },
  half_volley_shot: { durationSec: 0.79, contactNormalizedTime: 0.31 },
};

interface ManagedClip {
  group: AnimationGroup;
  category: AnimationCategory;
  originType: AnimationOriginType;
  mappedState: HumanLocomotionState | 'custom';
  loop: boolean;
  durationSec: number;
  weight: number;
  normalizedTime: number;
  sourceLabel?: string;
  retargeted?: boolean;
  rootMotionMode?: 'in-place' | 'root-motion-stripped';
  referenceSpeedMps: number;
  contactEvents: AnimationContactEvent[];
  primaryFoot: 'left' | 'right' | 'both';
}

export class AnimationController {
  private clips: ManagedClip[] = [];
  private activeClipName: string | null = null;
  private targetState: HumanLocomotionState = 'idle';
  private manualClipOverride: string | null = null;
  private oneShotRemainingSec = 0;
  private activeOneShotState: FootballOneShotState | null = null;
  private oneShotElapsedSec = 0;
  private activeOneShotFoot: 'left' | 'right' = 'right';
  private oneShotTotalDurationSec = 0;
  private activeClipElapsedSec = 0;
  private prevNormalizedTime = 0;
  private currentNormalizedTime = 0;
  private firedOneShotEventIds = new Set<string>();
  private contactListeners = new Set<AnimationContactEventListener>();
  private blendDurationSec = 0.24;
  private playbackSpeed = 1.0;
  private effectiveCadenceRatio = 1.0;
  private paused = false;

  // Reusable scratch structures to avoid per-frame GC allocations
  private readonly scratchWeightMap: Record<string, number> = {};
  private readonly scratchClipNames: string[] = [];
  private readonly scratchBlendQuat = new Quaternion();
  private readonly scratchBlendVec = new Vector3();
  private readonly blendAccumQuat = new Quaternion();
  private readonly scratchSyncedEntries: Array<{
    clip: ManagedClip;
    targetFrame: number;
    weight: number;
  }> = [];
  private readonly blendTargetSamples = new Map<
    object,
    Map<
      string,
      {
        dataType: number;
        sampleCount: number;
        weights: number[];
        values: unknown[];
      }
    >
  >();

  public onContactEvent(listener: AnimationContactEventListener): () => void {
    this.contactListeners.add(listener);
    return () => {
      this.contactListeners.delete(listener);
    };
  }

  public bindAnimationGroups(
    groups: AnimationGroup[],
    provenanceList?: ClipProvenanceMetadata[]
  ): void {
    for (const oldClip of this.clips) {
      oldClip.group.stop();
      oldClip.group.setWeightForAllAnimatables(0);
    }

    const provByName = new Map<string, ClipProvenanceMetadata>();
    for (const p of provenanceList ?? []) {
      provByName.set(p.clipName, p);
    }

    this.clips = groups.map((group) => {
      const prov = provByName.get(group.name);
      const mappedState = prov?.mappedState ?? classifyAnimationClipName(group.name);
      const isOneShot =
        prov !== undefined
          ? !prov.loop
          : mappedState === 'kick' || mappedState === 'pass' || mappedState === 'receive' || mappedState === 'jump_land';
      const fps = group.targetedAnimations[0]?.animation.framePerSecond || 30;
      const frameSpan = Math.max(0.01, group.to - group.from);
      const durationSec = prov?.durationSec ?? Number((frameSpan / fps).toFixed(2));
      group.stop();
      // AnimationController owns cross-fading via normalized per-clip weights (`computeNormalizedBlendWeights`).
      // Leaving Babylon's property-level `enableBlending = true` captures stale/rest T-pose `_originalBlendValue`
      // on fresh `start()` calls and freezes paused seeks (`seekScenarioTo`) at `_blendingFactor = 0`.
      group.enableBlending = false;
      for (const ta of group.targetedAnimations) {
        ta.animation.enableBlending = false;
      }
      group.setWeightForAllAnimatables(0);
      const contactEvents = prov?.contactEvents ?? getDefaultContactEventsForClip(group.name, mappedState);
      return {
        group,
        category: prov?.category ?? 'locomotion',
        originType: prov?.originType ?? 'externally-authored',
        mappedState,
        loop: !isOneShot,
        durationSec,
        weight: 0,
        normalizedTime: 0,
        sourceLabel: prov?.sourceLabel,
        retargeted: prov?.retargeted,
        rootMotionMode: prov?.rootMotionMode ?? 'in-place',
        referenceSpeedMps: prov?.referenceSpeedMps ?? getReferenceSpeedForState(mappedState),
        contactEvents,
        primaryFoot:
          contactEvents[0]?.foot ??
          (/left/i.test(group.name) ? 'left' : 'right'),
      };
    });

    this.resetForTimeline();
  }

  /**
   * Completely resets animation controller state to t = 0 (idle pose, clean blend weights,
   * cleared one-shot timers and contact-event flags) so deterministic timeline reconstruction
   * always starts from an identical baseline.
   */
  public resetForTimeline(): void {
    this.targetState = 'idle';
    this.manualClipOverride = null;
    this.oneShotRemainingSec = 0;
    this.oneShotElapsedSec = 0;
    this.activeOneShotState = null;
    this.activeOneShotFoot = 'right';
    this.oneShotTotalDurationSec = 0;
    this.oneShotElapsedSec = 0;
    this.activeClipElapsedSec = 0;
    this.prevNormalizedTime = 0;
    this.currentNormalizedTime = 0;
    this.firedOneShotEventIds.clear();
    this.effectiveCadenceRatio = 1.0;

    for (const clip of this.clips) {
      clip.weight = 0;
      clip.normalizedTime = 0;
      clip.group.stop();
      clip.group.setWeightForAllAnimatables(0);
    }

    const idleClip = this.findClipForState('idle') ?? this.clips[0] ?? null;
    this.activeClipName = idleClip ? idleClip.group.name : null;
    if (idleClip) {
      idleClip.weight = 1;
      idleClip.normalizedTime = 0;
      idleClip.group.reset();
      idleClip.group.start(true, this.playbackSpeed, idleClip.group.from, idleClip.group.to, false);
      idleClip.group.setWeightForAllAnimatables(1);
      idleClip.group.goToFrame(idleClip.group.from);
      if (this.paused) {
        idleClip.group.pause();
      }
    }
  }

  public getContactNormalizedTimeForState(state: 'kick' | 'pass' | 'receive'): number {
    const clip = this.findClipForState(state);
    if (!clip || clip.contactEvents.length === 0) {
      return state === 'kick' ? 0.634 : state === 'pass' ? 0.447 : 0.42;
    }
    return clip.contactEvents[0]?.normalizedTime ?? 0.5;
  }

  public getShotContactNormalizedTimeForState(
    state: ShotTechniqueOneShotState,
    preferredFoot: 'left' | 'right' = 'right'
  ): number {
    const clip = this.findClipForState(state, preferredFoot);
    if (clip && clip.contactEvents.length > 0) {
      return clip.contactEvents[0]?.normalizedTime ?? SHOT_TECHNIQUE_TIMING[state].contactNormalizedTime;
    }
    return SHOT_TECHNIQUE_TIMING[state].contactNormalizedTime;
  }

  private findClipForState(
    state: HumanLocomotionState | FootballOneShotState,
    preferredFoot?: 'left' | 'right',
    preferredLateralState?: 'strafe_left' | 'strafe_right'
  ): ManagedClip | null {
    const clipState: HumanLocomotionState | 'custom' =
      state === 'celebration_goal'
        ? 'custom'
        : isShotTechniqueOneShotState(state)
          ? 'kick'
          : state;
    if (preferredFoot && (clipState === 'pass' || clipState === 'kick')) {
      const footExact = this.clips.find(
        (c) => c.mappedState === clipState && c.primaryFoot === preferredFoot
      );
      if (footExact) return footExact;
    }

    // A jockeying player moving laterally must use the matching shuffle, not the
    // stationary crouch-idle clip. Resolve direction from player-local lateral velocity.
    if (clipState === 'jockey' && preferredLateralState) {
      const directional = this.clips.find((c) => c.mappedState === preferredLateralState);
      if (directional) return directional;
    }

    const exact = this.clips.find((c) => c.mappedState === clipState);
    if (exact) return exact;

    if (clipState === 'pass') {
      if (preferredFoot) {
        const kickFootMatch = this.clips.find(
          (c) => c.mappedState === 'kick' && c.primaryFoot === preferredFoot
        );
        if (kickFootMatch) return kickFootMatch;
      }
      return this.clips.find((c) => c.mappedState === 'kick') ?? null;
    }
    if (clipState === 'shield') {
      return (
        this.clips.find((c) => c.mappedState === 'jockey') ??
        this.clips.find((c) => c.mappedState === 'walk') ??
        this.clips[0] ??
        null
      );
    }
    if (clipState === 'strafe_left' || clipState === 'strafe_right') {
      // Never substitute the opposite shuffle: mirroring the wrong travel direction
      // makes the player cross/slide the wrong way. Prefer a neutral defensive fallback.
      return (
        this.clips.find((c) => c.mappedState === 'jockey') ??
        this.clips.find((c) => c.mappedState === 'walk') ??
        this.clips.find((c) => c.mappedState === 'jog') ??
        this.clips.find((c) => c.mappedState === 'idle') ??
        null
      );
    }
    if (clipState === 'backward') {
      return (
        this.clips.find((c) => c.mappedState === 'jockey') ??
        this.clips.find((c) => c.mappedState === 'walk') ??
        this.clips[0] ??
        null
      );
    }
    if (clipState === 'turn_left' || clipState === 'turn_right') {
      return (
        this.clips.find((c) => c.mappedState === 'walk') ??
        this.clips.find((c) => c.mappedState === 'jockey') ??
        this.clips.find((c) => c.mappedState === 'jog') ??
        this.clips[0] ??
        null
      );
    }
    if (clipState === 'brake') {
      return (
        this.clips.find((c) => c.mappedState === 'jockey') ??
        this.clips.find((c) => c.mappedState === 'idle') ??
        this.clips[0] ??
        null
      );
    }
    if (state === 'walk') {
      return (
        this.clips.find((c) => c.mappedState === 'jog') ??
        this.clips.find((c) => c.mappedState === 'idle') ??
        this.clips[0] ??
        null
      );
    }
    if (state === 'jockey') {
      // If no dedicated jockey clip exists and there is no lateral input, do not
      // invent leftward travel. A neutral walk/jog/idle fallback is biomechanically safer.
      return (
        this.clips.find((c) => c.mappedState === 'walk') ??
        this.clips.find((c) => c.mappedState === 'jog') ??
        this.clips.find((c) => c.mappedState === 'idle') ??
        null
      );
    }
    if (state === 'sprint') {
      return this.clips.find((c) => c.mappedState === 'jog') ?? this.clips[0] ?? null;
    }
    if (this.isOneShotState(state)) {
      return null;
    }
    return this.clips.find((c) => c.mappedState === 'idle') ?? this.clips[0] ?? null;
  }

  public setTargetLocomotionState(
    state: HumanLocomotionState,
    skipGroupPlayback = false,
    preferredLateralState?: 'strafe_left' | 'strafe_right'
  ): void {
    this.targetState = state;
    if (this.manualClipOverride) return;
    if (this.oneShotRemainingSec > 0) return;

    const clip = this.findClipForState(state, undefined, preferredLateralState);
    if (clip && clip.group.name !== this.activeClipName) {
      this.activateClip(clip, clip.loop, skipGroupPlayback);
    }
  }

  public static getOneShotSpeedMultiplier(state: FootballOneShotState | HumanLocomotionState | 'custom'): number {
    if (state === 'pass') return 1.55;
    if (state === 'kick') return 1.45;
    return 1.0;
  }

  public getEffectiveOneShotDurationSec(state: FootballOneShotState, preferredFoot: 'left' | 'right' = 'right'): number {
    const clip = this.findClipForState(state, preferredFoot);
    const speedMult = AnimationController.getOneShotSpeedMultiplier(state);
    const rawDuration = clip
      ? clip.durationSec
      : isShotTechniqueOneShotState(state)
        ? SHOT_TECHNIQUE_TIMING[state].durationSec
        : state === 'kick' ? 0.87 : state === 'pass' ? 0.57 : 0.42;
    return rawDuration / speedMult;
  }

  public getLeadTimeForState(state: FootballOneShotState, preferredFoot: 'left' | 'right' = 'right'): number {
    const clip = this.findClipForState(state, preferredFoot);
    if (!clip) {
      if (isShotTechniqueOneShotState(state)) {
        const timing = SHOT_TECHNIQUE_TIMING[state];
        return Math.max(
          0.20,
          Math.min(0.50, timing.contactNormalizedTime * timing.durationSec)
        );
      }
      return 0.22;
    }
    const speedMult = AnimationController.getOneShotSpeedMultiplier(state);
    const fallbackContact = state === 'kick' ? 0.5 : state === 'pass' ? 0.45 : 0.4;
    const contactNorm = clip.contactEvents[0]?.normalizedTime ?? fallbackContact;
    return Math.max(0.20, Math.min(0.45, (contactNorm * clip.durationSec) / speedMult));
  }

  public triggerOneShot(
    state: FootballOneShotState,
    skipGroupPlayback = false,
    preferredFoot: 'left' | 'right' = 'right'
  ): {
    clipName: string | null;
    durationSec: number;
    contactNormalizedTime: number;
    foot: 'left' | 'right';
    playbackSpeedMultiplier: number;
  } {
    const clip = this.findClipForState(state, preferredFoot);
    const speedMult = AnimationController.getOneShotSpeedMultiplier(state);
    const isBallStrike = state === 'kick' || state === 'pass' || state === 'receive' || isShotTechniqueOneShotState(state);
    if (isBallStrike) this.targetState = state === 'pass' || state === 'receive' ? state : 'kick';
    this.manualClipOverride = null;
    this.activeOneShotState = state;
    this.oneShotElapsedSec = 0;
    const resolvedFoot: 'left' | 'right' =
      clip && (clip.primaryFoot === 'left' || clip.primaryFoot === 'right')
        ? clip.primaryFoot
        : preferredFoot;
    this.activeOneShotFoot = resolvedFoot;

    const fallbackDurationByAction: Record<FootballOneShotState, number> = {
      kick: 0.42,
      pass: 0.42,
      receive: 0.42,
      goalkeeper_dive_left: 27 / 30,
      goalkeeper_dive_right: 27 / 30,
      goalkeeper_dive_left_low: 23 / 30,
      goalkeeper_dive_left_high: 28 / 30,
      goalkeeper_dive_right_low: 23 / 30,
      goalkeeper_dive_right_high: 28 / 30,
      goalkeeper_parry_left: 24 / 30,
      goalkeeper_parry_right: 24 / 30,
      goalkeeper_tip_over: 26 / 30,
      goalkeeper_tip_over_left: 26 / 30,
      goalkeeper_tip_over_right: 26 / 30,
      goalkeeper_claim: 23 / 30,
      goalkeeper_punch: 21 / 30,
      defender_block: 21 / 30,
      defender_tackle_left: 27 / 30,
      defender_tackle_right: 27 / 30,
      defender_intercept: 21 / 30,
      defender_clear: 25 / 30,
      header: 24 / 30,
      celebration_goal: 1.35,
      power_shot: SHOT_TECHNIQUE_TIMING.power_shot.durationSec,
      finesse_shot: SHOT_TECHNIQUE_TIMING.finesse_shot.durationSec,
      volley_shot: SHOT_TECHNIQUE_TIMING.volley_shot.durationSec,
      chip_shot: SHOT_TECHNIQUE_TIMING.chip_shot.durationSec,
      dipping_shot: SHOT_TECHNIQUE_TIMING.dipping_shot.durationSec,
      penalty_shot: SHOT_TECHNIQUE_TIMING.penalty_shot.durationSec,
      free_kick_shot: SHOT_TECHNIQUE_TIMING.free_kick_shot.durationSec,
      half_volley_shot: SHOT_TECHNIQUE_TIMING.half_volley_shot.durationSec,
    };
    const fallbackContactByAction: Record<FootballOneShotState, number> = {
      kick: 0.5,
      pass: 0.45,
      receive: 0.4,
      goalkeeper_dive_left: 0.58,
      goalkeeper_dive_right: 0.58,
      goalkeeper_dive_left_low: 0.54,
      goalkeeper_dive_left_high: 0.64,
      goalkeeper_dive_right_low: 0.54,
      goalkeeper_dive_right_high: 0.64,
      goalkeeper_parry_left: 0.56,
      goalkeeper_parry_right: 0.56,
      goalkeeper_tip_over: 0.66,
      goalkeeper_tip_over_left: 0.66,
      goalkeeper_tip_over_right: 0.66,
      goalkeeper_claim: 0.52,
      goalkeeper_punch: 0.61,
      defender_block: 0.56,
      defender_tackle_left: 0.58,
      defender_tackle_right: 0.58,
      defender_intercept: 0.52,
      defender_clear: 0.62,
      header: 0.56,
      celebration_goal: 0.5,
      power_shot: SHOT_TECHNIQUE_TIMING.power_shot.contactNormalizedTime,
      finesse_shot: SHOT_TECHNIQUE_TIMING.finesse_shot.contactNormalizedTime,
      volley_shot: SHOT_TECHNIQUE_TIMING.volley_shot.contactNormalizedTime,
      chip_shot: SHOT_TECHNIQUE_TIMING.chip_shot.contactNormalizedTime,
      dipping_shot: SHOT_TECHNIQUE_TIMING.dipping_shot.contactNormalizedTime,
      penalty_shot: SHOT_TECHNIQUE_TIMING.penalty_shot.contactNormalizedTime,
      free_kick_shot: SHOT_TECHNIQUE_TIMING.free_kick_shot.contactNormalizedTime,
      half_volley_shot: SHOT_TECHNIQUE_TIMING.half_volley_shot.contactNormalizedTime,
    };

    if (!clip) {
      const durationSec = fallbackDurationByAction[state] / speedMult;
      this.oneShotRemainingSec = durationSec;
      this.oneShotTotalDurationSec = durationSec;
      this.activeClipElapsedSec = 0;
      this.prevNormalizedTime = 0;
      this.currentNormalizedTime = 0;
      this.firedOneShotEventIds.clear();
      return {
        clipName: null,
        durationSec,
        contactNormalizedTime: fallbackContactByAction[state],
        foot: resolvedFoot,
        playbackSpeedMultiplier: speedMult,
      };
    }
    const effectiveDurationSec = clip.durationSec / speedMult;
    this.oneShotRemainingSec = Math.max(0.32, effectiveDurationSec);
    this.oneShotTotalDurationSec = this.oneShotRemainingSec;
    this.activateClip(clip, false, skipGroupPlayback);
    const contactNorm = clip.contactEvents[0]?.normalizedTime ?? fallbackContactByAction[state];
    return {
      clipName: clip.group.name,
      durationSec: effectiveDurationSec,
      contactNormalizedTime: contactNorm,
      foot: resolvedFoot,
      playbackSpeedMultiplier: speedMult,
    };
  }

  public playClipByName(name: string, manualLock = true): void {
    const clip = this.clips.find((c) => c.group.name === name);
    if (!clip) return;
    this.manualClipOverride = manualLock ? name : null;
    if (clip.loop) {
      this.oneShotRemainingSec = 0;
      this.oneShotTotalDurationSec = 0;
      this.activeOneShotState = null;
    } else {
      this.oneShotRemainingSec = clip.durationSec;
      this.oneShotTotalDurationSec = clip.durationSec;
      this.activeOneShotState = this.isOneShotState(clip.mappedState) ? clip.mappedState : null;
      this.oneShotElapsedSec = 0;
      this.activeOneShotFoot = clip.primaryFoot === 'left' ? 'left' : 'right';
    }
    this.activateClip(clip, clip.loop);
  }

  public clearManualClipOverride(): void {
    this.manualClipOverride = null;
  }

  public hasActiveOneShot(): boolean {
    return this.oneShotRemainingSec > 0 && this.activeOneShotState !== null;
  }

  public getActiveOneShotName(): FootballOneShotState | null {
    return this.oneShotRemainingSec > 0 ? this.activeOneShotState : null;
  }

  private isPhaseCompatibleLocomotion(state: HumanLocomotionState | 'custom'): boolean {
    return (
      state === 'walk' ||
      state === 'jog' ||
      state === 'sprint' ||
      state === 'jockey' ||
      state === 'backward' ||
      state === 'strafe_left' ||
      state === 'strafe_right'
    );
  }

  private getEffectiveBlendDurationSec(activeClip: ManagedClip | null): number {
    if (!activeClip) return this.blendDurationSec;
    if (
      activeClip.mappedState === 'kick' ||
      activeClip.mappedState === 'pass' ||
      activeClip.mappedState === 'receive' ||
      activeClip.mappedState === 'brake'
    ) {
      return Math.min(this.blendDurationSec, 0.11);
    }
    if (this.isPhaseCompatibleLocomotion(activeClip.mappedState) || activeClip.mappedState === 'idle') {
      return Math.max(this.blendDurationSec, 0.21);
    }
    return this.blendDurationSec;
  }

  private activateClip(clip: ManagedClip, loop: boolean, skipGroupPlayback = false): void {
    const prevClip = this.clips.find((c) => c.group.name === this.activeClipName) ?? null;
    const shouldMatchStridePhase =
      loop &&
      clip.loop &&
      clip.durationSec > 0.05 &&
      prevClip !== null &&
      this.isPhaseCompatibleLocomotion(prevClip.mappedState) &&
      this.isPhaseCompatibleLocomotion(clip.mappedState);

    const startNorm = shouldMatchStridePhase ? this.currentNormalizedTime % 1 : 0;

    this.activeClipName = clip.group.name;
    this.activeClipElapsedSec = startNorm * clip.durationSec;
    this.prevNormalizedTime = startNorm;
    this.currentNormalizedTime = startNorm;
    clip.normalizedTime = startNorm;
    this.firedOneShotEventIds.clear();
    if (skipGroupPlayback) return;
    if (this.paused) {
      clip.weight = 1;
      for (const c of this.clips) {
        if (c !== clip) c.weight = 0;
      }
      this.syncAnimationGroupsToState(true);
      return;
    }
    const speed =
      this.playbackSpeed *
      (clip.loop
        ? this.effectiveCadenceRatio
        : AnimationController.getOneShotSpeedMultiplier(clip.mappedState));
    if (!clip.group.isPlaying || !loop) {
      clip.group.reset();
      clip.group.start(loop, speed, clip.group.from, clip.group.to, false);
      clip.group.setWeightForAllAnimatables(clip.weight);
      if (startNorm > 0.001) {
        const targetFrame = clip.group.from + startNorm * (clip.group.to - clip.group.from);
        clip.group.goToFrame(targetFrame, true);
      }
    }
  }

  public setPlaybackSpeed(speed: number): void {
    this.playbackSpeed = Math.max(0.2, Math.min(2.0, speed));
    for (const clip of this.clips) {
      const clipRate = clip.loop
        ? this.effectiveCadenceRatio
        : AnimationController.getOneShotSpeedMultiplier(clip.mappedState);
      clip.group.speedRatio = this.playbackSpeed * clipRate;
    }
  }

  public setPaused(paused: boolean): void {
    const wasPaused = this.paused;
    this.paused = paused;
    if (paused) {
      for (const clip of this.clips) {
        if (clip.group.isPlaying) {
          clip.group.pause();
        }
      }
      return;
    }

    if (wasPaused) {
      // Re-sync weights, target frame, speedRatio, and active playback cleanly on resume
      // so seeked or rig-swapped paused states never drift or play stale poses.
      this.syncAnimationGroupsToState(false);
    } else {
      for (const clip of this.clips) {
        if (clip.weight > 0.01 || clip.group.name === this.activeClipName) {
          if (!clip.group.isPlaying) {
            clip.group.play(clip.loop);
          }
          clip.group.speedRatio = this.playbackSpeed * this.effectiveCadenceRatio;
        }
      }
    }
  }

  public setBlendDurationSec(duration: number): void {
    this.blendDurationSec = Math.max(0.05, Math.min(0.6, duration));
  }

  public update(
    dtSec: number,
    currentSpeedMps = 0,
    options?: { deterministicReplay?: boolean }
  ): void {
    const dt = sanitizeSimulationDeltaSeconds(dtSec);
    if (dt === 0) return;
    const deterministicReplay = options?.deterministicReplay ?? false;
    if (!deterministicReplay && this.paused) return;

    if (this.clips.length === 0) {
      if (this.oneShotRemainingSec > 0) {
        this.oneShotElapsedSec += dt;
        this.oneShotRemainingSec = Math.max(0, this.oneShotRemainingSec - dt);
        if (this.oneShotRemainingSec === 0) {
          this.activeOneShotState = null;
          this.oneShotTotalDurationSec = 0;
        }
      }
      return;
    }

    const activeClip = this.clips.find((c) => c.group.name === this.activeClipName) ?? null;

    if (this.manualClipOverride || !activeClip) {
      this.effectiveCadenceRatio = 1.0;
    } else if (!activeClip.loop) {
      this.effectiveCadenceRatio = AnimationController.getOneShotSpeedMultiplier(activeClip.mappedState);
    } else {
      this.effectiveCadenceRatio = computeCadenceSpeedRatio(
        currentSpeedMps,
        activeClip.referenceSpeedMps,
        activeClip.mappedState
      );
    }
    // `dt` is already in simulation seconds (`rawDtSec * timeScale` or fixed scenario dt);
    // Babylon's AnimationGroup.speedRatio scales wall-clock playback by `playbackSpeed`.
    const simTimeRate = this.effectiveCadenceRatio;

    // Track active clip normalized progress & dispatch exact contact-time events
    if (activeClip && activeClip.durationSec > 0.01) {
      this.prevNormalizedTime = this.currentNormalizedTime;
      this.activeClipElapsedSec += dt * simTimeRate;
      const rawNorm = this.activeClipElapsedSec / activeClip.durationSec;
      this.currentNormalizedTime = activeClip.loop
        ? rawNorm % 1
        : Math.min(1, rawNorm);
      activeClip.normalizedTime = this.currentNormalizedTime;

      for (const ev of activeClip.contactEvents) {
        const crossed = activeClip.loop
          ? (this.prevNormalizedTime <= ev.normalizedTime &&
              this.currentNormalizedTime >= ev.normalizedTime) ||
            (this.prevNormalizedTime > this.currentNormalizedTime &&
              (ev.normalizedTime >= this.prevNormalizedTime ||
                ev.normalizedTime <= this.currentNormalizedTime))
          : !this.firedOneShotEventIds.has(ev.id) &&
            this.currentNormalizedTime >= ev.normalizedTime;

        if (crossed) {
          if (!activeClip.loop) {
            this.firedOneShotEventIds.add(ev.id);
          }
          for (const listener of this.contactListeners) {
            listener(ev, activeClip.group.name);
          }
        }
      }
    }

    if (this.oneShotRemainingSec > 0) {
      this.oneShotElapsedSec += dt;
      this.oneShotRemainingSec = Math.max(0, this.oneShotRemainingSec - dt);

      // Smooth action continuity: once pass/kick follow-through completes (norm >= 0.82) AND
      // registered contact events have fired (or reached tail 0.90), blend cleanly back into active movement
      const isStrikeFollowThroughDone =
        (this.activeOneShotState === 'pass' || this.activeOneShotState === 'kick') &&
        this.currentNormalizedTime >= 0.82 &&
        (this.firedOneShotEventIds.size > 0 || this.currentNormalizedTime >= 0.9) &&
        currentSpeedMps > 0.45 &&
        this.targetState !== 'idle' &&
        this.targetState !== 'kick' &&
        this.targetState !== 'pass' &&
        this.targetState !== 'receive';

      if (isStrikeFollowThroughDone) {
        this.oneShotRemainingSec = 0;
      }

      if (this.oneShotRemainingSec === 0) {
        this.activeOneShotState = null;
        this.oneShotElapsedSec = 0;
        this.oneShotTotalDurationSec = 0;
        if (!this.manualClipOverride) {
          const nextClip = this.findClipForState(this.targetState);
          if (nextClip && nextClip.group.name !== this.activeClipName) {
            this.activateClip(nextClip, nextClip.loop, deterministicReplay);
          }
        }
      }
    }

    for (const key in this.scratchWeightMap) {
      delete this.scratchWeightMap[key];
    }
    this.scratchClipNames.length = 0;
    for (const c of this.clips) {
      this.scratchWeightMap[c.group.name] = c.weight;
      this.scratchClipNames.push(c.group.name);
    }

    const activeBlendDuration = this.getEffectiveBlendDurationSec(activeClip);
    const nextWeights = computeNormalizedBlendWeights(
      this.scratchWeightMap,
      this.scratchClipNames,
      this.activeClipName,
      dt,
      activeBlendDuration
    );

    for (const clip of this.clips) {
      const w = nextWeights[clip.group.name] ?? 0;
      clip.weight = w;
      const clipCadence = this.manualClipOverride
        ? 1.0
        : !clip.loop
          ? AnimationController.getOneShotSpeedMultiplier(clip.mappedState)
          : clip.group.name === this.activeClipName
            ? this.effectiveCadenceRatio
            : computeCadenceSpeedRatio(currentSpeedMps, clip.referenceSpeedMps, clip.mappedState);
      const clipGroupSpeed = this.playbackSpeed * clipCadence;

      if (clip.group.name !== this.activeClipName && w > 0.005 && clip.durationSec > 0.01) {
        const nextNorm = clip.normalizedTime + (dt * clipCadence) / clip.durationSec;
        clip.normalizedTime = clip.loop ? nextNorm % 1 : Math.min(1, nextNorm);
      }
      if (!deterministicReplay) {
        clip.group.setWeightForAllAnimatables(w);
        clip.group.speedRatio = clipGroupSpeed;
        if (w <= 0.005 && clip.group.isPlaying && clip.group.name !== this.activeClipName) {
          clip.group.stop();
        } else if (w > 0.005 && !clip.group.isPlaying && clip.loop) {
          clip.group.start(true, clipGroupSpeed, clip.group.from, clip.group.to, false);
        }
      }
    }
  }

  /**
   * Synchronizes Babylon AnimationGroups to exact deterministic weights and frame positions
   * after timeline reconstruction or deterministic export stepping.
   * Passing `forcePaused = true` freezes groups at `targetFrame` so `scene.render()` evaluates
   * the exact deterministic pose without advancing animations by wall-clock time.
   */
  public syncAnimationGroupsToState(forcePaused = false): void {
    const shouldPause = forcePaused || this.paused;

    const activeClip = this.clips.find((c) => c.group.name === this.activeClipName) ?? null;
    const relevantClips = this.clips.filter(
      (clip) => clip.weight > 0.005 || (clip === activeClip && activeClip.weight <= 0.005)
    );
    if (relevantClips.length === 0 && activeClip) {
      relevantClips.push(activeClip);
    }

    const relevantSet = new Set(relevantClips);
    let weightSum = 0;
    for (const c of relevantClips) {
      weightSum += Math.max(0, c.weight);
    }

    const syncedEntries = this.scratchSyncedEntries;
    syncedEntries.length = 0;

    for (const clip of this.clips) {
      if (!relevantSet.has(clip)) {
        clip.group.stop();
        clip.group.setWeightForAllAnimatables(0);
        continue;
      }

      const norm =
        clip.group.name === this.activeClipName ? this.currentNormalizedTime : clip.normalizedTime;
      const targetFrame = clip.group.from + norm * (clip.group.to - clip.group.from);
      const appliedWeight =
        weightSum > 0.0001
          ? Math.max(0, clip.weight) / weightSum
          : clip === activeClip
            ? 1
            : 1 / relevantClips.length;

      const clipRate = clip.loop
        ? this.effectiveCadenceRatio
        : AnimationController.getOneShotSpeedMultiplier(clip.mappedState);
      const clipAppliedSpeed = this.playbackSpeed * clipRate;
      if (!clip.group.isStarted) {
        clip.group.start(clip.loop, clipAppliedSpeed, clip.group.from, clip.group.to, false);
      } else {
        clip.group.speedRatio = clipAppliedSpeed;
      }
      clip.group.setWeightForAllAnimatables(appliedWeight);
      // Direct synchronous evaluation (`useWeight = false`) avoids stale deferred `_lateAnimationHolders`
      // overwriting Foot IK during paused seeks and keeps Animatable frame offsets synchronized.
      clip.group.goToFrame(targetFrame, false);
      if (shouldPause) {
        if (clip.group.isPlaying) {
          clip.group.pause();
        }
      } else if (!clip.group.isPlaying) {
        clip.group.play(clip.loop);
      }

      if (appliedWeight > 0.0001) {
        syncedEntries.push({ clip, targetFrame, weight: appliedWeight });
      }
    }

    // When multiple clips are cross-fading, synchronously blend every targeted `(target, property)`
    // across active clips so paused frames, seek jumps, and Foot IK see the true weighted pose.
    if (syncedEntries.length > 1) {
      for (const propMap of this.blendTargetSamples.values()) {
        for (const bucket of propMap.values()) {
          bucket.sampleCount = 0;
        }
      }

      for (const entry of syncedEntries) {
        for (const ta of entry.clip.group.targetedAnimations) {
          if (!ta.target || !ta.animation) continue;
          const prop = ta.animation.targetProperty;
          if (!prop) continue;
          let propMap = this.blendTargetSamples.get(ta.target);
          if (!propMap) {
            propMap = new Map();
            this.blendTargetSamples.set(ta.target, propMap);
          }
          let bucket = propMap.get(prop);
          if (!bucket) {
            bucket = { dataType: ta.animation.dataType, sampleCount: 0, weights: [], values: [] };
            propMap.set(prop, bucket);
          } else {
            bucket.dataType = ta.animation.dataType;
          }
          const clampedFrame = Math.max(
            entry.clip.group.from,
            Math.min(entry.clip.group.to, entry.targetFrame)
          );
          const idx = bucket.sampleCount++;
          bucket.weights[idx] = entry.weight;
          bucket.values[idx] = ta.animation.evaluate(clampedFrame);
        }
      }

      for (const [target, propMap] of this.blendTargetSamples.entries()) {
        const targetRecord = target as Record<string, unknown>;
        for (const [prop, bucket] of propMap.entries()) {
          const count = bucket.sampleCount;
          if (count === 0) continue;
          if (count === 1) {
            const single = bucket.values[0];
            const dest = targetRecord[prop];
            if (dest && typeof (dest as { copyFrom?: (v: unknown) => void }).copyFrom === 'function') {
              (dest as { copyFrom: (v: unknown) => void }).copyFrom(single);
            } else {
              targetRecord[prop] = single;
            }
            continue;
          }

          let totalW = 0;
          for (let i = 0; i < count; i++) {
            totalW += bucket.weights[i]!;
          }
          if (totalW <= 1e-6) continue;

          if (bucket.dataType === Animation.ANIMATIONTYPE_QUATERNION) {
            let hasAccum = false;
            let accumW = 0;
            for (let i = 0; i < count; i++) {
              const q = bucket.values[i] as Quaternion;
              const w = bucket.weights[i]!;
              if (!q) continue;
              if (!hasAccum) {
                this.blendAccumQuat.copyFrom(q);
                accumW = w;
                hasAccum = true;
              } else {
                accumW += w;
                // Align quaternion hemisphere polarity to guarantee shortest-arc SLERP (zero 360° flips)
                if (Quaternion.Dot(this.blendAccumQuat, q) < 0) {
                  this.scratchBlendQuat.set(-q.x, -q.y, -q.z, -q.w);
                  Quaternion.SlerpToRef(
                    this.blendAccumQuat,
                    this.scratchBlendQuat,
                    w / accumW,
                    this.blendAccumQuat
                  );
                } else {
                  Quaternion.SlerpToRef(this.blendAccumQuat, q, w / accumW, this.blendAccumQuat);
                }
              }
            }
            if (hasAccum) {
              const dest = targetRecord[prop];
              if (dest instanceof Quaternion) {
                dest.copyFrom(this.blendAccumQuat);
              } else {
                targetRecord[prop] = this.blendAccumQuat.clone();
              }
            }
          } else if (bucket.dataType === Animation.ANIMATIONTYPE_VECTOR3) {
            this.scratchBlendVec.set(0, 0, 0);
            for (let i = 0; i < count; i++) {
              const v = bucket.values[i] as Vector3;
              if (!v) continue;
              const nw = bucket.weights[i]! / totalW;
              this.scratchBlendVec.x += v.x * nw;
              this.scratchBlendVec.y += v.y * nw;
              this.scratchBlendVec.z += v.z * nw;
            }
            const dest = targetRecord[prop];
            if (dest instanceof Vector3) {
              dest.copyFrom(this.scratchBlendVec);
            } else {
              targetRecord[prop] = this.scratchBlendVec.clone();
            }
          } else if (bucket.dataType === Animation.ANIMATIONTYPE_FLOAT) {
            let sum = 0;
            for (let i = 0; i < count; i++) {
              sum += Number(bucket.values[i]) * (bucket.weights[i]! / totalW);
            }
            targetRecord[prop] = sum;
          }
        }
      }
    }
  }

  public getActiveNormalizedTime(): number {
    return this.currentNormalizedTime;
  }

  public hasClipForState(state: HumanLocomotionState | FootballOneShotState): boolean {
    return this.findClipForState(state) !== null;
  }

  public getActiveOneShotState(
    out?: {
      state: FootballOneShotState | null;
      foot: 'left' | 'right';
      normalizedTime: number;
      remainingSec: number;
    }
  ): {
    state: FootballOneShotState | null;
    foot: 'left' | 'right';
    normalizedTime: number;
    remainingSec: number;
  } {
    const result = out ?? {
      state: null,
      foot: 'right' as const,
      normalizedTime: 0,
      remainingSec: 0,
    };
    if (!this.activeOneShotState || this.oneShotRemainingSec <= 0) {
      result.state = null;
      result.foot = 'right';
      result.normalizedTime = 0;
      result.remainingSec = 0;
      return result;
    }
    result.state = this.activeOneShotState;
    result.foot = this.activeOneShotFoot;
    result.normalizedTime =
      this.oneShotTotalDurationSec > 0.01
        ? Math.max(0, Math.min(1, this.oneShotElapsedSec / this.oneShotTotalDurationSec))
        : this.currentNormalizedTime;
    result.remainingSec = this.oneShotRemainingSec;
    return result;
  }

  private isOneShotState(state: HumanLocomotionState | FootballOneShotState | 'custom'): state is FootballOneShotState {
    return state === 'kick' || state === 'pass' || state === 'receive' ||
      state === 'goalkeeper_dive_left' || state === 'goalkeeper_dive_right' ||
      state === 'goalkeeper_claim' || state === 'goalkeeper_punch' ||
      state === 'defender_block' || state === 'defender_tackle_left' ||
      state === 'defender_tackle_right' || state === 'defender_intercept' ||
      state === 'defender_clear' || state === 'header' || isShotTechniqueOneShotState(state as FootballOneShotState);
  }

  public getState(): AnimationControllerState {
    const clips: AnimationClipInfo[] = this.clips.map((c) => ({
      name: c.group.name,
      category: c.category,
      originType: c.originType,
      mappedState: c.mappedState,
      durationSec: c.durationSec,
      weight: Number(c.weight.toFixed(3)),
      normalizedTime:
        c.group.name === this.activeClipName
          ? Number(this.currentNormalizedTime.toFixed(3))
          : Number(c.normalizedTime.toFixed(3)),
      isPlaying: c.group.isPlaying,
      loop: c.loop,
      sourceLabel: c.sourceLabel,
      retargeted: c.retargeted,
      rootMotionMode: c.rootMotionMode,
      referenceSpeedMps: c.referenceSpeedMps,
      contactEvents: c.contactEvents,
    }));
    return {
      activeClipName: this.activeClipName,
      targetState: this.targetState,
      blendDurationSec: this.blendDurationSec,
      playbackSpeed: this.playbackSpeed,
      effectiveCadenceRatio: this.effectiveCadenceRatio,
      paused: this.paused,
      clips,
    };
  }

  public dispose(): void {
    for (const clip of this.clips) {
      clip.group.stop();
      clip.group.setWeightForAllAnimatables(0);
    }
    this.clips = [];
    this.activeClipName = null;
    this.manualClipOverride = null;
    this.oneShotRemainingSec = 0;
    this.activeOneShotState = null;
    this.oneShotTotalDurationSec = 0;
    this.firedOneShotEventIds.clear();
    this.contactListeners.clear();
    this.scratchSyncedEntries.length = 0;
    this.blendTargetSamples.clear();
  }
}
