import { KICK_WINDUP_LEAD_SEC } from './ballPhysicsMath';
import { BALL_RADIUS_M } from './locomotionMath';
import { getTeamAttackDir } from './stadiumSpec';
import {
  BallFsmState,
  BallStateSnapshot,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
  ScenarioEventCommand,
  TacticalScenarioDefinition,
} from './types';

export type TacticalActionIntent =
  | 'DRIBBLE'
  | 'PASS'
  | 'RECEIVE'
  | 'RUN_SUPPORT'
  | 'PRESS'
  | 'COVER'
  | 'SHOOT'
  | 'IDLE';

export interface ChoreographyActorDirective {
  actorId: string;
  targetX: number;
  targetZ: number;
  action: TacticalActionIntent;
  pace: 'walk' | 'jog' | 'sprint' | 'jockey' | 'backward';
  facingOverrideDeg: number | null;
  windupKick: boolean;
}

export interface ChoreographyTickEvaluation {
  simTimeSec: number;
  activeMarkerLabelEn: string;
  activeMarkerLabelAr: string;
  ballFsmState: BallFsmState;
  upcomingKickEvents: ScenarioEventCommand[];
  actorDirectives: Map<string, ChoreographyActorDirective>;
  lockedActorIds: Set<string>;
}

/**
 * Pure deterministic lookup of scheduled pass/shoot events entering their
 * pre-contact kick wind-up window (`[timeSec - leadSec, timeSec)`).
 */
export function evaluateUpcomingKickWindups(
  events: readonly ScenarioEventCommand[],
  currentTimeSec: number,
  leadSec = KICK_WINDUP_LEAD_SEC
): ScenarioEventCommand[] {
  const safeLead = Math.max(0.05, Math.min(0.5, leadSec));
  const out: ScenarioEventCommand[] = [];
  for (const ev of events) {
    if (ev.type !== 'pass' && ev.type !== 'shoot') continue;
    const remaining = ev.timeSec - currentTimeSec;
    if (remaining > 1e-6 && remaining <= safeLead + 1e-6) {
      out.push(ev);
    }
  }
  return out;
}

/**
 * Decoupled deterministic Tactical Choreography Adapter (same fixed-tick beat discipline as maydan6v6).
 * Evaluates a scenario's exact metric (x, z) actor directives, tactical action intent,
 * and pre-kick wind-up cues for any simulation timestamp without touching 3D meshes.
 */
export function evaluateTacticalChoreographyFrame(params: {
  scenario: TacticalScenarioDefinition;
  simTimeSec: number;
  ball: BallStateSnapshot;
  actorPositions: ReadonlyArray<{ id: string; team: 'home' | 'away'; x: number; z: number }>;
  windupLeadSec?: number;
}): ChoreographyTickEvaluation {
  const { scenario, simTimeSec, ball, actorPositions } = params;
  const leadSec = params.windupLeadSec ?? KICK_WINDUP_LEAD_SEC;
  const ballFsmState: BallFsmState =
    ball.fsmState ?? (ball.ownerActorId ? 'CARRIED' : 'LOOSE');

  let activeMarker = scenario.markers[0] ?? {
    timeSec: 0,
    labelAr: scenario.titleAr,
    labelEn: scenario.titleEn,
  };
  for (const marker of scenario.markers) {
    if (simTimeSec >= marker.timeSec) {
      activeMarker = marker;
    }
  }

  const upcomingKickEvents = ball.disallowCarry
    ? []
    : evaluateUpcomingKickWindups(scenario.events, simTimeSec, leadSec);
  const upcomingByActorId = new Map<string, ScenarioEventCommand>();
  for (const ev of upcomingKickEvents) {
    if (!upcomingByActorId.has(ev.actorId)) {
      upcomingByActorId.set(ev.actorId, ev);
    }
  }

  // Track latest choreography command per actor up to current simTimeSec
  const latestCmdByActor = new Map<string, ScenarioEventCommand>();
  for (const ev of scenario.events) {
    if (ev.type === 'phase_reset') continue;
    if (ev.timeSec <= simTimeSec + 1e-6) {
      latestCmdByActor.set(ev.actorId, ev);
    }
  }

  const actorDirectives = new Map<string, ChoreographyActorDirective>();
  const lockedActorIds = new Set<string>();

  for (const actor of actorPositions) {
    const upcomingKick = upcomingByActorId.get(actor.id);
    const latestCmd = latestCmdByActor.get(actor.id);
    const hasBall = !ball.disallowCarry && ball.ownerActorId === actor.id;

    if (upcomingKick && hasBall) {
      const targetX = upcomingKick.targetX ?? actor.x;
      const targetZ =
        upcomingKick.targetZ ?? actor.z + getTeamAttackDir(actor.team) * 12;
      const facingDeg = (Math.atan2(targetX - actor.x, targetZ - actor.z) * 180) / Math.PI;
      lockedActorIds.add(actor.id);
      actorDirectives.set(actor.id, {
        actorId: actor.id,
        targetX: actor.x,
        targetZ: actor.z,
        action: upcomingKick.type === 'shoot' ? 'SHOOT' : 'PASS',
        pace: 'walk',
        facingOverrideDeg: facingDeg,
        windupKick: true,
      });
      continue;
    }

    if (
      !ball.disallowCarry &&
      ballFsmState === 'PASS_FLIGHT' &&
      ball.intendedReceiverId === actor.id
    ) {
      const aimX = ball.passTargetX ?? ball.x;
      const aimZ = ball.passTargetZ ?? ball.z;
      const faceBallDeg = (Math.atan2(ball.x - actor.x, ball.z - actor.z) * 180) / Math.PI;
      lockedActorIds.add(actor.id);
      actorDirectives.set(actor.id, {
        actorId: actor.id,
        targetX: aimX,
        targetZ: aimZ,
        action: 'RECEIVE',
        pace: Math.hypot(aimX - actor.x, aimZ - actor.z) > 2.0 ? 'sprint' : 'jog',
        facingOverrideDeg: faceBallDeg,
        windupKick: false,
      });
      continue;
    }

    if (latestCmd && simTimeSec - latestCmd.timeSec <= 1.8) {
      let action: TacticalActionIntent = 'IDLE';
      if (latestCmd.type === 'move') action = hasBall ? 'DRIBBLE' : 'RUN_SUPPORT';
      else if (latestCmd.type === 'pass') action = 'PASS';
      else if (latestCmd.type === 'shoot') action = 'SHOOT';
      else if (latestCmd.type === 'receive') action = 'RECEIVE';
      else if (latestCmd.type === 'press') action = 'PRESS';
      else if (
        latestCmd.type === 'intercept' ||
        latestCmd.type === 'defender_block' ||
        latestCmd.type === 'defender_tackle' ||
        latestCmd.type === 'defender_clear'
      ) {
        action = 'COVER';
      }

      lockedActorIds.add(actor.id);
      actorDirectives.set(actor.id, {
        actorId: actor.id,
        targetX: latestCmd.targetX ?? actor.x,
        targetZ: latestCmd.targetZ ?? actor.z,
        action,
        pace: latestCmd.pace ?? (action === 'PRESS' ? 'sprint' : 'jog'),
        facingOverrideDeg: latestCmd.facingDeg ?? null,
        windupKick: false,
      });
      continue;
    }

    actorDirectives.set(actor.id, {
      actorId: actor.id,
      targetX: actor.x,
      targetZ: actor.z,
      action: hasBall ? 'DRIBBLE' : 'IDLE',
      pace: 'jockey',
      facingOverrideDeg: null,
      windupKick: false,
    });
  }

  return {
    simTimeSec,
    activeMarkerLabelEn: activeMarker.labelEn,
    activeMarkerLabelAr: activeMarker.labelAr,
    ballFsmState,
    upcomingKickEvents,
    actorDirectives,
    lockedActorIds,
  };
}

/**
 * Reusable deterministic dribble -> pass -> receive -> move -> shoot -> goal tactical sequence
 * structured with the same clean beat spacing as maydan6v6 choreography.
 */
export function buildPassMoveShootChoreographyScenario(
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS
): TacticalScenarioDefinition {
  const halfL = bounds.halfLengthM;
  const goalLineZ = halfL;

  return {
    id: 'choreo-pass-move-shoot',
    category: 'attacking',
    titleAr: 'تمريرة وتحرك وإنهاء متزامن',
    titleEn: 'Synced Pass -> Move -> Shoot Choreography',
    descriptionAr: 'مثال تكتيكي دقيق: مراوغة ثم تمريرة متزامنة ثم استلام وتوسيع زاوية ثم تسديدة داخل الشباك.',
    descriptionEn: 'Deterministic choreography: dribble -> timed pass -> receive & cushion -> move -> shot -> goal.',
    durationSec: 7.5,
    loop: false,
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    pitchBounds: bounds,
    players: [
      {
        id: 'home_cm',
        label: 'CM #8',
        jerseyNumber: 8,
        team: 'home',
        role: 'CM',
        startX: -4.0,
        startZ: -5.0,
        startHeadingDeg: 18,
        startsWithBall: true,
      },
      {
        id: 'home_st',
        label: 'ST #9',
        jerseyNumber: 9,
        team: 'home',
        role: 'ST',
        startX: 2.2,
        startZ: 2.5,
        startHeadingDeg: 180,
      },
      {
        id: 'away_cb',
        label: 'CB #4',
        jerseyNumber: 4,
        team: 'away',
        role: 'CB',
        startX: -3.2,
        startZ: 12.0,
        startHeadingDeg: 180,
      },
      {
        id: 'away_gk',
        label: 'GK #1',
        jerseyNumber: 1,
        team: 'away',
        role: 'GK',
        startX: 0.0,
        startZ: goalLineZ - 1.2,
        startHeadingDeg: 180,
      },
    ],
    ballStart: {
      x: -3.85,
      y: BALL_RADIUS_M,
      z: -4.52,
      ownerActorId: 'home_cm',
    },
    events: [
      { id: 'c_cm_dribble', timeSec: 0.05, actorId: 'home_cm', type: 'move', targetX: -2.0, targetZ: -1.5, pace: 'jog' },
      { id: 'c_st_check', timeSec: 0.1, actorId: 'home_st', type: 'move', targetX: 2.4, targetZ: 4.5, pace: 'jog', facingDeg: 205 },
      { id: 'c_cb_cover', timeSec: 0.15, actorId: 'away_cb', type: 'move', targetX: -2.8, targetZ: 14.5, pace: 'jockey', facingDeg: 180 },
      { id: 'c_cm_pass', timeSec: 1.35, actorId: 'home_cm', type: 'pass', targetActorId: 'home_st', targetX: 2.4, targetZ: 4.5, powerMps: 13.5, loftMps: 0.15 },
      { id: 'c_cm_support', timeSec: 1.85, actorId: 'home_cm', type: 'move', targetX: -4.5, targetZ: 8.0, pace: 'sprint' },
      { id: 'c_st_drive', timeSec: 2.65, actorId: 'home_st', type: 'move', targetX: 1.6, targetZ: Math.min(halfL - 10.5, 13.5), pace: 'jog' },
      { id: 'c_st_shoot', timeSec: 4.35, actorId: 'home_st', type: 'shoot', targetX: 1.5, targetZ: goalLineZ + 1.0, powerMps: 23.5, loftMps: 1.6, curveSpin: 1.2 },
    ],
    cameraCues: [
      { timeSec: 0, preset: 'broadcast', focusActorId: 'centroid', labelAr: 'لقطة تكتيكية', labelEn: 'Tactical Broadcast' },
    ],
    markers: [
      { timeSec: 0, labelAr: '1) مراوغة وتموضع', labelEn: '1) Dribble & Shape' },
      { timeSec: 1.35, labelAr: '2) تمريرة متزامنة', labelEn: '2) Timed Pass' },
      { timeSec: 2.65, labelAr: '3) استلام وانطلاق', labelEn: '3) Receive & Drive' },
      { timeSec: 4.35, labelAr: '4) تسديدة وهدف', labelEn: '4) Finish & Goal' },
    ],
  };
}
