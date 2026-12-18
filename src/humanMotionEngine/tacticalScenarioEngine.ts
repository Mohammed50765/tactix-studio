import { getTacticalScenarioById } from './tacticalScenarioCatalog';
import { clampFiniteTimeSeconds, sanitizeSimulationDeltaSeconds } from './simulationTime';
import {
  ScenarioCameraCue,
  ScenarioEventCommand,
  ScenarioPlaybackState,
  TacticalScenarioDefinition,
} from './types';

export interface ScenarioTickOutput {
  triggeredEvents: ScenarioEventCommand[];
  triggeredCameraCue: ScenarioCameraCue | null;
  didLoopReset: boolean;
  playback: ScenarioPlaybackState;
}

export const FIXED_SCENARIO_STEP_DT_SEC = 1 / 60;

export interface DeterministicTimelineStepPlan {
  clampedTimeSec: number;
  fullSteps: number;
  remainderSec: number;
}

/**
 * Decomposes a target timeline timestamp into deterministic fixed substeps
 * (60Hz simulation grid) plus an optional sub-step remainder >= 1ms.
 */
export function computeDeterministicTimelineSteps(
  targetTimeSec: number,
  durationSec: number,
  stepDtSec = FIXED_SCENARIO_STEP_DT_SEC
): DeterministicTimelineStepPlan {
  const safeDuration = Number.isFinite(durationSec) ? Math.max(0, durationSec) : 0;
  const safeStepDtSec =
    Number.isFinite(stepDtSec) && stepDtSec > 1e-6 ? stepDtSec : FIXED_SCENARIO_STEP_DT_SEC;
  const clampedTimeSec = clampFiniteTimeSeconds(targetTimeSec, safeDuration);
  const fullSteps = Math.floor(clampedTimeSec / safeStepDtSec + 1e-9);
  const rawRemainder = Math.max(0, clampedTimeSec - fullSteps * safeStepDtSec);
  const remainderSec = rawRemainder >= 0.001 ? rawRemainder : 0;
  return { clampedTimeSec, fullSteps, remainderSec };
}

export interface ScenarioStepOptions {
  allowLoop?: boolean;
}

/**
 * Pure deterministic Tactical Scenario Engine.
 * Decoupled completely from Babylon.js rendering and skeletal animation internals so
 * scenarios execute identically in Node unit tests and real-time 3D production.
 */
export class TacticalScenarioEngine {
  private scenario: TacticalScenarioDefinition;
  private currentTimeSec = 0;
  private firedEventIds = new Set<string>();
  private firedCameraCueIndices = new Set<number>();

  constructor(initialScenarioId = 'single-player-lab') {
    this.scenario = getTacticalScenarioById(initialScenarioId);
  }

  public loadScenario(scenarioId: string): TacticalScenarioDefinition {
    this.scenario = getTacticalScenarioById(scenarioId);
    this.resetTimeline();
    return this.scenario;
  }

  public loadScenarioDefinition(definition: TacticalScenarioDefinition): TacticalScenarioDefinition {
    this.scenario = definition;
    this.resetTimeline();
    return this.scenario;
  }

  public getScenario(): TacticalScenarioDefinition {
    return this.scenario;
  }

  public getCurrentTimeSec(): number {
    return this.currentTimeSec;
  }

  public setExactTimeSec(timeSec: number): void {
    this.currentTimeSec = clampFiniteTimeSeconds(timeSec, this.scenario.durationSec);
  }

  public resetTimeline(): void {
    this.currentTimeSec = 0;
    this.firedEventIds.clear();
    this.firedCameraCueIndices.clear();
  }

  /**
   * Jumps timeline cleanly to `targetTimeSec` (e.g., clicking a timeline marker),
   * returning all historical events up to that moment so actors can re-evaluate smoothly.
   */
  public seekTo(targetTimeSec: number): {
    replayEvents: ScenarioEventCommand[];
    activeCameraCue: ScenarioCameraCue | null;
  } {
    const clamped = clampFiniteTimeSeconds(targetTimeSec, this.scenario.durationSec);
    this.currentTimeSec = clamped;
    this.firedEventIds.clear();
    this.firedCameraCueIndices.clear();

    const replayEvents: ScenarioEventCommand[] = [];
    for (const ev of this.scenario.events) {
      if (ev.timeSec <= clamped + 1e-6) {
        this.firedEventIds.add(ev.id);
        replayEvents.push(ev);
      }
    }

    let activeCameraCue: ScenarioCameraCue | null = null;
    this.scenario.cameraCues.forEach((cue, idx) => {
      if (cue.timeSec <= clamped + 1e-6) {
        this.firedCameraCueIndices.add(idx);
        activeCameraCue = cue;
      }
    });

    return { replayEvents, activeCameraCue };
  }

  public step(
    dtSec: number,
    paused: boolean,
    options?: ScenarioStepOptions
  ): ScenarioTickOutput {
    const triggeredEvents: ScenarioEventCommand[] = [];
    let triggeredCameraCue: ScenarioCameraCue | null = null;
    let didLoopReset = false;
    const allowLoop = options?.allowLoop ?? true;
    const dt = sanitizeSimulationDeltaSeconds(dtSec);

    if (!paused && dt > 0 && this.scenario.durationSec > 0) {
      this.currentTimeSec += dt;

      if (this.currentTimeSec >= this.scenario.durationSec) {
        if (allowLoop && this.scenario.loop && this.scenario.id !== 'single-player-lab') {
          this.resetTimeline();
          didLoopReset = true;
        } else {
          this.currentTimeSec = this.scenario.durationSec;
        }
      }

      for (const ev of this.scenario.events) {
        if (!this.firedEventIds.has(ev.id) && this.currentTimeSec + 1e-6 >= ev.timeSec) {
          this.firedEventIds.add(ev.id);
          triggeredEvents.push(ev);
        }
      }

      this.scenario.cameraCues.forEach((cue, idx) => {
        if (!this.firedCameraCueIndices.has(idx) && this.currentTimeSec + 1e-6 >= cue.timeSec) {
          this.firedCameraCueIndices.add(idx);
          triggeredCameraCue = cue;
        }
      });
    }

    return {
      triggeredEvents,
      triggeredCameraCue,
      didLoopReset,
      playback: this.getPlaybackState(),
    };
  }

  public getPlaybackState(): ScenarioPlaybackState {
    let activeMarker = this.scenario.markers[0] ?? {
      timeSec: 0,
      labelAr: this.scenario.titleAr,
      labelEn: this.scenario.titleEn,
    };
    for (const m of this.scenario.markers) {
      if (this.currentTimeSec >= m.timeSec) {
        activeMarker = m;
      }
    }

    const dur = Math.max(0.01, this.scenario.durationSec);
    return {
      activeScenarioId: this.scenario.id,
      titleAr: this.scenario.titleAr,
      titleEn: this.scenario.titleEn,
      currentTimeSec: Number(this.currentTimeSec.toFixed(2)),
      durationSec: this.scenario.durationSec,
      normalizedProgress: Number(Math.min(1, this.currentTimeSec / dur).toFixed(3)),
      activeMarkerLabelAr: activeMarker.labelAr,
      activeMarkerLabelEn: activeMarker.labelEn,
      isMultiPlayer: this.scenario.players.length > 1,
      actorCount: this.scenario.players.length,
      markers: this.scenario.markers,
    };
  }
}
