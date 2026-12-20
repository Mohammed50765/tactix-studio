import {
  CameraPresetId,
  GoalDimensionsSpec,
  MatchFormatId,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
  PlayerRole,
  ProductionViewportAspect,
  ScenarioCameraCue,
  ScenarioEventCommand,
  ScenarioMarker,
  ScenarioPlayerSpec,
  TacticalScenarioDefinition,
  TeamSide,
} from '../types';

export type DirectorLanguage = 'ar' | 'en';
export type ActionExecutionSource = 'mocap-clip' | 'animation-library' | 'hybrid-clip' | 'procedural-approx';
export type OverlayTone = 'gold' | 'crimson' | 'emerald' | 'white' | 'neutral';
export type OverlayPosition = 'top' | 'bottom' | 'center-low';

export interface SceneGraphPlayerNode extends ScenarioPlayerSpec {
  tacticalRoleNoteAr?: string;
  tacticalRoleNoteEn?: string;
}

export interface SceneGraphBeat {
  id: string;
  order: number;
  startSec: number;
  endSec: number;
  titleAr: string;
  titleEn: string;
  narrationAr: string;
  narrationEn: string;
  captionAr: string;
  captionEn: string;
  explanationAr: string;
  explanationEn: string;
  tone: OverlayTone;
}

export interface SceneGraphActionNode extends ScenarioEventCommand {
  beatId: string;
  executionSource: ActionExecutionSource;
  clipOrMethodLabel: string;
}

export interface SceneGraphCameraShot extends ScenarioCameraCue {
  id: string;
  durationSec: number;
  transition: 'cut' | 'smooth';
}

export interface SceneGraphOverlayCue {
  id: string;
  beatId?: string;
  startSec: number;
  endSec: number;
  kind: 'title' | 'caption' | 'callout' | 'summary';
  textAr: string;
  textEn: string;
  subtextAr?: string;
  subtextEn?: string;
  position: OverlayPosition;
  tone: OverlayTone;
  rtl: boolean;
}

export interface SceneGraphAudioCue {
  id: string;
  timeSec: number;
  durationSec?: number;
  kind: 'narration-beat' | 'whistle' | 'pass-kick' | 'shot-strike' | 'crowd-swell';
  label: string;
  text?: string;
  gain: number;
}

export type SceneGraphTacticalOverlay =
  | {
      id: string;
      kind: 'ring';
      startSec: number;
      endSec: number;
      actorId: string;
      radiusM?: number;
      tone: OverlayTone;
    }
  | {
      id: string;
      kind: 'zone';
      startSec: number;
      endSec: number;
      x: number;
      z: number;
      radiusXM: number;
      radiusZM: number;
      tone: OverlayTone;
    }
  | {
      id: string;
      kind: 'line';
      startSec: number;
      endSec: number;
      fromActorId: string;
      toActorId: string;
      tone: OverlayTone;
      dashed?: boolean;
    }
  | {
      id: string;
      kind: 'arrow';
      startSec: number;
      endSec: number;
      fromX?: number;
      fromZ?: number;
      fromActorId?: string;
      toX: number;
      toZ: number;
      tone: OverlayTone;
    };

export interface TacticalSceneGraph {
  id: string;
  version: 1;
  createdAtIso: string;
  sourceScript: string;
  language: DirectorLanguage;
  aspect: ProductionViewportAspect;
  conceptId: string;
  titleAr: string;
  titleEn: string;
  teachingObjectiveAr: string;
  teachingObjectiveEn: string;
  homeFormation: string;
  awayFormation: string;
  matchFormat?: MatchFormatId;
  pitchBounds?: PitchZoneBounds;
  goalDimensions?: GoalDimensionsSpec;
  enableTeamCooperation?: boolean;
  enableLeadTimeWindup?: boolean;
  durationSec: number;
  loop: boolean;
  ballStart: { x: number; y: number; z: number; ownerActorId: string | null };
  players: SceneGraphPlayerNode[];
  beats: SceneGraphBeat[];
  actions: SceneGraphActionNode[];
  cameras: SceneGraphCameraShot[];
  overlays: SceneGraphOverlayCue[];
  tacticalOverlays?: SceneGraphTacticalOverlay[];
  audioCues: SceneGraphAudioCue[];
}

export interface ActiveSceneGraphOverlayState {
  topBanner: SceneGraphOverlayCue | null;
  bottomCaption: SceneGraphOverlayCue | null;
  callout: SceneGraphOverlayCue | null;
  activeBeat: SceneGraphBeat | null;
}

function clampCoord(value: number, limit: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(Math.max(-limit, Math.min(limit, value)).toFixed(2));
}

export function inferActionExecutionMetadata(
  cmd: Pick<ScenarioEventCommand, 'type' | 'pace'>
): { executionSource: ActionExecutionSource; clipOrMethodLabel: string } {
  if (cmd.type === 'pass') {
    return { executionSource: 'mocap-clip', clipOrMethodLabel: 'CMU_Soccer_Pass (@0.447)' };
  }
  if (cmd.type === 'goalkeeper_set') {
    return { executionSource: 'hybrid-clip', clipOrMethodLabel: 'UAL_Crouch_Idle + Goalkeeper Ready Pose' };
  }
  if (cmd.type === 'goalkeeper_save') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'Timed Goalkeeper Dive + Animation-Synced Deflection' };
  }
  if (cmd.type === 'goalkeeper_claim') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'Two-Hand Goalkeeper Claim + Ball Capture' };
  }
  if (cmd.type === 'goalkeeper_punch') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'Goalkeeper Punch + Ball Deflection' };
  }
  if (cmd.type === 'defender_tackle') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'Timed Sliding/Lateral Tackle + Ball Recovery' };
  }
  if (cmd.type === 'defender_block') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'Defensive Shot Block + Ball Deflection' };
  }
  if (cmd.type === 'defender_clear') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'MAYDAN Dedicated Defensive Clearance Pose + Timed Ball Strike' };
  }
  if (cmd.type === 'header') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'MAYDAN Aerial Jump + Neck/Head Impact Pose + Head-Height Ball Impulse' };
  }
  if (cmd.type === 'phase_reset') {
    return { executionSource: 'procedural-approx', clipOrMethodLabel: 'Chapter Reset Cut' };
  }
  if (cmd.type === 'shoot') {
    return { executionSource: 'mocap-clip', clipOrMethodLabel: 'CMU_Soccer_Kick (@0.634)' };
  }
  if (cmd.type === 'receive') {
    return {
      executionSource: 'procedural-approx',
      clipOrMethodLabel: 'Procedural Foot-IK First-Touch Cushion',
    };
  }
  if (cmd.type === 'shield') {
    return {
      executionSource: 'hybrid-clip',
      clipOrMethodLabel: 'UAL_Crouch_Fwd_Loop + Procedural Shielding Offset',
    };
  }
  if (cmd.type === 'hold_face') {
    return { executionSource: 'animation-library', clipOrMethodLabel: 'UAL_Idle_Loop' };
  }
  const pace = cmd.pace ?? (cmd.type === 'press' || cmd.type === 'intercept' ? 'sprint' : 'jog');
  switch (pace) {
    case 'walk':
      return { executionSource: 'animation-library', clipOrMethodLabel: 'UAL_Walk_Loop' };
    case 'sprint':
      return { executionSource: 'animation-library', clipOrMethodLabel: 'UAL_Sprint_Loop' };
    case 'jockey':
      return { executionSource: 'hybrid-clip', clipOrMethodLabel: 'CMU_Lateral_Shuffle / UAL_Crouch' };
    case 'backward':
      return { executionSource: 'mocap-clip', clipOrMethodLabel: 'CMU_Walk_Backward' };
    default:
      return { executionSource: 'animation-library', clipOrMethodLabel: 'UAL_Jog_Fwd_Loop' };
  }
}

/**
 * Compiles a structured `TacticalSceneGraph` into an executable `TacticalScenarioDefinition`
 * consumed directly by MAYDAN's existing deterministic 60Hz `TacticalScenarioEngine`,
 * `scenarioTimeline`, `BallInteractionEngine`, and `exportHumanMotion3DVideo` pipeline.
 */
export function compileSceneGraphToScenario(
  graph: TacticalSceneGraph
): TacticalScenarioDefinition {
  const bounds = graph.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const halfW = bounds.halfWidthM - 0.6;
  const halfL = bounds.halfLengthM - 0.6;
  const safeDuration = Math.max(4, Math.min(70, Number(graph.durationSec.toFixed(2))));

  const players: ScenarioPlayerSpec[] = graph.players.map((p) => ({
    id: p.id,
    label: p.label,
    jerseyNumber: p.jerseyNumber,
    team: p.team,
    role: p.role,
    startX: clampCoord(p.startX, halfW),
    startZ: clampCoord(p.startZ, halfL),
    startHeadingDeg: Number.isFinite(p.startHeadingDeg) ? p.startHeadingDeg : 0,
    startsWithBall: p.startsWithBall,
  }));

  const events: ScenarioEventCommand[] = [...graph.actions]
    .sort((a, b) => a.timeSec - b.timeSec || a.id.localeCompare(b.id))
    .map((act) => {
      const isGoalStrike = act.type === 'shoot' || act.type === 'header';
      const maxTargetZ = isGoalStrike ? bounds.halfLengthM + 0.5 : halfL;
      return {
        id: act.id,
        timeSec: Math.max(0, Math.min(safeDuration - 0.05, Number(act.timeSec.toFixed(3)))),
        actorId: act.actorId,
        type: act.type,
        targetX: act.targetX !== undefined ? clampCoord(act.targetX, halfW) : undefined,
        targetZ: act.targetZ !== undefined ? clampCoord(act.targetZ, maxTargetZ) : undefined,
      targetActorId: act.targetActorId,
      pace: act.pace,
      facingDeg: act.facingDeg,
      powerMps: act.powerMps,
      loftMps: act.loftMps,
      curveSpin: act.curveSpin,
      foot: act.foot,
      direction: act.direction,
      ready: act.ready,
      dribbleStyle: act.dribbleStyle,
      passLoftType: act.passLoftType,
      desiredApexM: act.desiredApexM,
      positions: act.positions ? act.positions.map((p) => ({ ...p })) : undefined,
      noteAr: act.noteAr,
      noteEn: act.noteEn,
      };
    });

  const sortedCameras = [...graph.cameras].sort((a, b) => a.timeSec - b.timeSec);
  const cameraCues: ScenarioCameraCue[] =
    sortedCameras.length > 0
      ? sortedCameras.map((c) => ({
          timeSec: Math.max(0, Math.min(safeDuration, Number(c.timeSec.toFixed(3)))),
          preset: c.preset,
          focusActorId: c.focusActorId ?? 'centroid',
          transition: c.transition,
          labelAr: c.labelAr,
          labelEn: c.labelEn,
        }))
      : [{
          timeSec: 0,
          preset: graph.players.length === 1 ? 'player_track' : 'tactical_overview',
          focusActorId:
            graph.players.length === 1
              ? graph.players[0]?.id ?? 'ball'
              : graph.players.length > 1
                ? 'centroid'
                : 'ball',
        }];

  const markers: ScenarioMarker[] =
    graph.beats.length > 0
      ? [...graph.beats]
          .sort((a, b) => a.startSec - b.startSec)
          .map((beat, idx) => ({
            timeSec: Math.max(0, Math.min(safeDuration, Number(beat.startSec.toFixed(2)))),
            labelAr: `${idx + 1}) ${beat.titleAr}`,
            labelEn: `${idx + 1}) ${beat.titleEn}`,
          }))
      : [
          {
            timeSec: 0,
            labelAr: graph.titleAr,
            labelEn: graph.titleEn,
          },
        ];

  const category: TacticalScenarioDefinition['category'] =
    graph.conceptId.includes('press') || graph.conceptId.includes('trap')
      ? 'pressing-cover'
      : graph.conceptId.includes('defen') || graph.conceptId.includes('line')
        ? 'defensive-line'
        : graph.conceptId.includes('counter') || graph.conceptId.includes('transition')
          ? 'transitions'
          : 'attacking';

  return {
    id: graph.id,
    category,
    titleAr: graph.titleAr,
    titleEn: graph.titleEn,
    descriptionAr: graph.teachingObjectiveAr,
    descriptionEn: graph.teachingObjectiveEn,
    durationSec: safeDuration,
    loop: graph.loop,
    matchFormat: graph.matchFormat,
    homeFormation: graph.homeFormation,
    awayFormation: graph.awayFormation,
    pitchBounds: graph.pitchBounds ? { ...graph.pitchBounds } : undefined,
    goalDimensions: graph.goalDimensions ? { ...graph.goalDimensions } : undefined,
    enableTeamCooperation: graph.enableTeamCooperation,
    enableLeadTimeWindup: graph.enableLeadTimeWindup,
    ballStart: {
      x: clampCoord(graph.ballStart.x, halfW),
      y: Math.max(0.115, graph.ballStart.y || 0.115),
      z: clampCoord(graph.ballStart.z, halfL),
      ownerActorId: graph.ballStart.ownerActorId,
    },
    players,
    events,
    cameraCues,
    markers,
  };
}

/**
 * Lifts any existing built-in `TacticalScenarioDefinition` into the unified `TacticalSceneGraph`
 * representation so built-in scenarios and autonomously directed scenes share one canonical schema.
 */
export function liftScenarioToSceneGraph(
  scenario: TacticalScenarioDefinition,
  options?: { language?: DirectorLanguage; aspect?: ProductionViewportAspect; sourceScript?: string }
): TacticalSceneGraph {
  const language = options?.language ?? 'ar';
  const aspect = options?.aspect ?? '9:16';
  const durationSec = Math.max(4, scenario.durationSec);

  const sortedMarkers =
    scenario.markers.length > 0
      ? [...scenario.markers].sort((a, b) => a.timeSec - b.timeSec)
      : [{ timeSec: 0, labelAr: scenario.titleAr, labelEn: scenario.titleEn }];

  const beats: SceneGraphBeat[] = sortedMarkers.map((m, idx) => {
    const startSec = Number(m.timeSec.toFixed(2));
    const nextStart = sortedMarkers[idx + 1]?.timeSec ?? durationSec;
    const endSec = Number(Math.max(startSec + 0.5, Math.min(durationSec, nextStart)).toFixed(2));
    return {
      id: `${scenario.id}_beat_${idx + 1}`,
      order: idx + 1,
      startSec,
      endSec,
      titleAr: m.labelAr,
      titleEn: m.labelEn,
      narrationAr: m.labelAr,
      narrationEn: m.labelEn,
      captionAr: m.labelAr,
      captionEn: m.labelEn,
      explanationAr: scenario.descriptionAr,
      explanationEn: scenario.descriptionEn,
      tone: idx === 0 ? 'gold' : idx === sortedMarkers.length - 1 ? 'emerald' : 'neutral',
    };
  });

  const actions: SceneGraphActionNode[] = scenario.events.map((ev) => {
    const owningBeat =
      beats.find((b) => ev.timeSec >= b.startSec && ev.timeSec <= b.endSec) ?? beats[0]!;
    const meta = inferActionExecutionMetadata(ev);
    return {
      ...ev,
      beatId: owningBeat.id,
      executionSource: meta.executionSource,
      clipOrMethodLabel: meta.clipOrMethodLabel,
    };
  });

  const cameras: SceneGraphCameraShot[] =
    scenario.cameraCues.length > 0
      ? scenario.cameraCues.map((cue, idx) => {
          const nextTime = scenario.cameraCues[idx + 1]?.timeSec ?? durationSec;
          return {
            id: `${scenario.id}_cam_${idx + 1}`,
            ...cue,
            durationSec: Number(Math.max(0.5, nextTime - cue.timeSec).toFixed(2)),
            transition: idx === 0 ? 'cut' : 'smooth',
          };
        })
      : [
          {
            id: `${scenario.id}_cam_1`,
            timeSec: 0,
            preset: scenario.players.length === 1 ? 'player_track' : 'tactical_overview',
            focusActorId:
              scenario.players.length === 1
                ? scenario.players[0]?.id ?? 'ball'
                : scenario.players.length > 1
                  ? 'centroid'
                  : 'ball',
            durationSec,
            transition: 'cut',
          },
        ];

  const overlays: SceneGraphOverlayCue[] = beats.map((b, idx) => ({
    id: `${scenario.id}_ov_${idx + 1}`,
    beatId: b.id,
    startSec: b.startSec,
    endSec: b.endSec,
    kind: idx === 0 ? 'title' : 'caption',
    textAr: b.captionAr,
    textEn: b.captionEn,
    position: idx === 0 ? 'top' : 'bottom',
    tone: b.tone,
    rtl: language === 'ar',
  }));

  const audioCues: SceneGraphAudioCue[] = [
    ...beats.map((b) => ({
      id: `${scenario.id}_aud_nar_${b.order}`,
      timeSec: b.startSec,
      durationSec: Number((b.endSec - b.startSec).toFixed(2)),
      kind: 'narration-beat' as const,
      label: b.titleEn,
      text: language === 'ar' ? b.narrationAr : b.narrationEn,
      gain: 1.0,
    })),
    ...actions
      .filter((a) => a.type === 'pass' || a.type === 'shoot')
      .map((a) => ({
        id: `${scenario.id}_aud_sfx_${a.id}`,
        timeSec: Number((a.timeSec + (a.type === 'shoot' ? 0.72 : 0.56)).toFixed(2)),
        kind: (a.type === 'shoot' ? 'shot-strike' : 'pass-kick') as 'shot-strike' | 'pass-kick',
        label: a.type === 'shoot' ? 'Shot impact' : 'Pass contact',
        gain: 0.42,
      })),
  ];

  return {
    id: scenario.id,
    version: 1,
    createdAtIso: '2026-01-01T00:00:00.000Z',
    sourceScript:
      options?.sourceScript?.trim() ||
      (language === 'ar' ? scenario.descriptionAr : scenario.descriptionEn),
    language,
    aspect,
    conceptId: scenario.id,
    titleAr: scenario.titleAr,
    titleEn: scenario.titleEn,
    teachingObjectiveAr: scenario.descriptionAr,
    teachingObjectiveEn: scenario.descriptionEn,
    homeFormation: 'Custom',
    awayFormation: 'Custom',
    durationSec,
    loop: scenario.loop,
    ballStart: {
      x: scenario.ballStart.x,
      y: scenario.ballStart.y,
      z: scenario.ballStart.z,
      ownerActorId: scenario.ballStart.ownerActorId ?? null,
    },
    players: scenario.players.map((p) => ({ ...p })),
    beats,
    actions,
    cameras,
    overlays,
    audioCues,
  };
}

/**
 * Pure deterministic overlay & beat evaluator at timestamp `tSec`.
 * Used identically by live preview, timeline scrubbing, and exported MP4 frames.
 */
export function evaluateSceneGraphOverlaysAtTime(
  graph: TacticalSceneGraph | null,
  timeSec: number
): ActiveSceneGraphOverlayState {
  if (!graph) {
    return { topBanner: null, bottomCaption: null, callout: null, activeBeat: null };
  }
  const t = Math.max(0, Math.min(graph.durationSec, timeSec));
  const activeBeat =
    graph.beats.find((b) => t >= b.startSec - 1e-4 && t < b.endSec + 1e-4) ??
    graph.beats[graph.beats.length - 1] ??
    null;

  let topBanner: SceneGraphOverlayCue | null = null;
  let bottomCaption: SceneGraphOverlayCue | null = null;
  let callout: SceneGraphOverlayCue | null = null;

  for (const ov of graph.overlays) {
    if (t < ov.startSec - 1e-4 || t > ov.endSec + 1e-4) continue;
    if (ov.position === 'top') topBanner = ov;
    else if (ov.position === 'center-low') callout = ov;
    else bottomCaption = ov;
  }

  return { topBanner, bottomCaption, callout, activeBeat };
}

/**
 * Pure deterministic camera shot lookup at timestamp `tSec`.
 */
export function evaluateSceneGraphCameraAtTime(
  graph: TacticalSceneGraph | null,
  timeSec: number
): SceneGraphCameraShot | null {
  if (!graph || graph.cameras.length === 0) return null;
  const sorted = [...graph.cameras].sort((a, b) => a.timeSec - b.timeSec);
  let active = sorted[0]!;
  for (const cam of sorted) {
    if (cam.timeSec <= timeSec + 1e-4) {
      active = cam;
    }
  }
  return active;
}

/**
 * Pure deterministic 3D pitch tactical overlay filter at timestamp `tSec`.
 * Used identically by Babylon.js live rendering and deterministic video export.
 */
export function evaluateSceneGraphTacticalOverlaysAtTime(
  graph: TacticalSceneGraph | null,
  timeSec: number
): SceneGraphTacticalOverlay[] {
  if (!graph?.tacticalOverlays || graph.tacticalOverlays.length === 0) return [];
  const t = Math.max(0, Math.min(graph.durationSec, timeSec));
  const atEnd = t >= graph.durationSec - 1e-4;
  return graph.tacticalOverlays.filter((ov) => {
    const afterStart = t >= ov.startSec - 1e-4;
    const beforeEnd = atEnd
      ? t <= ov.endSec + 1e-4 && ov.endSec >= graph.durationSec - 1e-2
      : t < ov.endSec - 1e-4;
    return afterStart && beforeEnd;
  });
}

export function serializeSceneGraph(graph: TacticalSceneGraph): string {
  return JSON.stringify(graph, null, 2);
}

export function deserializeSceneGraph(json: string): TacticalSceneGraph {
  const parsed = JSON.parse(json) as Partial<TacticalSceneGraph>;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.players) || !Array.isArray(parsed.actions)) {
    throw new Error('Invalid TacticalSceneGraph JSON payload.');
  }
  return parsed as TacticalSceneGraph;
}

export function createSceneGraphPlayer(params: {
  id: string;
  label: string;
  jerseyNumber: number;
  team: TeamSide;
  role: PlayerRole;
  startX: number;
  startZ: number;
  startHeadingDeg: number;
  startsWithBall?: boolean;
  tacticalRoleNoteAr?: string;
  tacticalRoleNoteEn?: string;
}): SceneGraphPlayerNode {
  return {
    ...params,
    startX: Number(params.startX.toFixed(2)),
    startZ: Number(params.startZ.toFixed(2)),
    startHeadingDeg: Number(params.startHeadingDeg.toFixed(1)),
  };
}

export type SupportedCameraPreset = CameraPresetId;
