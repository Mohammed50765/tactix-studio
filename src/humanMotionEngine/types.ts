export type MaydanProductionMode = 'tactical-disc' | 'human-player' | 'hybrid';

export interface ProductionModeDescriptor {
  id: MaydanProductionMode;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
  implementedInHumanEngine: boolean;
  available: boolean;
  statusTagAr: string;
  statusTagEn: string;
}

export type HumanLocomotionState =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'brake'
  | 'backward'
  | 'turn_left'
  | 'turn_right'
  | 'strafe_left'
  | 'strafe_right'
  | 'pass'
  | 'kick'
  | 'receive'
  | 'shield'
  | 'jockey'
  | 'jump_land'
  | 'goalkeeper_dive_left'
  | 'goalkeeper_dive_right'
  | 'goalkeeper_dive_left_low'
  | 'goalkeeper_dive_left_high'
  | 'goalkeeper_dive_right_low'
  | 'goalkeeper_dive_right_high'
  | 'goalkeeper_parry_left'
  | 'goalkeeper_parry_right'
  | 'goalkeeper_tip_over'
  | 'goalkeeper_tip_over_left'
  | 'goalkeeper_tip_over_right'
  | 'goalkeeper_claim'
  | 'goalkeeper_punch'
  | 'defender_block'
  | 'defender_tackle_left'
  | 'defender_tackle_right'
  | 'defender_intercept'
  | 'defender_clear' | 'header'
  | 'half_volley_shot';

export type FootballOneShotState =
  | 'kick'
  | 'pass'
  | 'receive'
  | 'goalkeeper_dive_left'
  | 'goalkeeper_dive_right'
  | 'goalkeeper_dive_left_low'
  | 'goalkeeper_dive_left_high'
  | 'goalkeeper_dive_right_low'
  | 'goalkeeper_dive_right_high'
  | 'goalkeeper_parry_left'
  | 'goalkeeper_parry_right'
  | 'goalkeeper_tip_over'
  | 'goalkeeper_tip_over_left'
  | 'goalkeeper_tip_over_right'
  | 'goalkeeper_claim'
  | 'goalkeeper_punch'
  | 'defender_block'
  | 'defender_tackle_left'
  | 'defender_tackle_right'
  | 'defender_intercept'
  | 'defender_clear'
  | 'header'
  | 'celebration_goal'
  | 'power_shot'
  | 'finesse_shot'
  | 'volley_shot'
  | 'chip_shot'
  | 'dipping_shot'
  | 'penalty_shot'
  | 'free_kick_shot'
  | 'half_volley_shot';

export type AnimationCategory =
  | 'locomotion'
  | 'football-attack'
  | 'football-defense'
  | 'recovery';

export type AnimationOriginType =
  | 'optical-mocap'
  | 'externally-authored'
  | 'procedural';

export type ContactEventType =
  | 'foot-strike'
  | 'pass-release'
  | 'shot-release'
  | 'ball-trap'
  | 'left-foot-plant'
  | 'right-foot-plant'
  | 'goalkeeper-save-contact'
  | 'goalkeeper-claim-contact'
  | 'goalkeeper-punch-contact'
  | 'defender-block-contact'
  | 'defender-tackle-contact'
  | 'defender-intercept-contact'
  | 'defender-clear-contact'
  | 'header-contact';

export interface AnimationContactEvent {
  id: string;
  type: ContactEventType;
  normalizedTime: number; // [0..1] along clip duration
  foot: 'left' | 'right' | 'both';
  note?: string;
}

export type CameraPresetId =
  | 'stadium_aerial'
  | 'stadium_exterior'
  | 'broadcast'
  | 'tactical_overview'
  | 'touchline'
  | 'player_track'
  | 'low_action'
  | 'action_closeup'
  | 'follow'
  | 'topdown'
  | 'side'
  | 'front'
  | 'rear'
  | 'three_quarter';

export type StadiumPresentationMode = 'cinematic' | 'tactical';

export type AthleteReactionTag =
  | 'idle-scan'
  | 'track-ball'
  | 'anticipate-pass'
  | 'brace-pressure'
  | 'feint-evade'
  | 'track-cut'
  | 'exploit-space'
  | 'turnover-recover'
  | 'turnover-attack'
  | 'react-deflection'
  | 'shield-protect'
  | 'stumble-recover';

export type FootballDrillId =
  | 'free-roam'
  | 'audit-demo'
  | 'half-turn-receive'
  | 'sprint-cutback'
  | 'box-strike';

export type TeamSide = 'home' | 'away';

export type PlayerRole = 'GK' | 'RB' | 'CB' | 'LB' | 'CDM' | 'CM' | 'RW' | 'LW' | 'ST';

export type FootballActionType =
  | 'pass'
  | 'shoot'
  | 'receive'
  | 'trap'
  | 'dribble'
  | 'shield'
  | 'intercept'
  | 'deflect'
  | 'clear'
  | 'header';

export type PerformanceQualityPreset = 'high' | 'balanced' | 'android-mobile';

export type ProductionViewportAspect = '16:9' | '9:16';

export type MatchFormatId = '5v5' | '6v6' | '7v7' | 'custom';

export type DribbleStyle =
  | 'close-control'
  | 'sprint-push'
  | 'inside-cut'
  | 'outside-cut'
  | 'body-feint'
  | 'stepover'
  | 'stop-and-go'
  | 'cut-inside'
  | 'cut-outside'
  | 'shield-carry'
  | 'turn-with-ball'
  | 'beat-defender'
  | 'double-touch'
  | 'ball-roll'
  | 'heavy-touch-recover';

export type ShotTechnique = 'power' | 'finesse' | 'volley' | 'half-volley' | 'chip' | 'dipping' | 'penalty' | 'free-kick';

export type PassLoftType =
  | 'ground-short'
  | 'ground-medium'
  | 'ground-long'
  | 'one-touch'
  | 'through-ball'
  | 'wall-pass'
  | 'loft-chip'
  | 'loft-medium'
  | 'loft-switch'
  | 'loft-through'
  | 'loft-cross'
  | 'loft-high';

export interface PitchZoneBounds {
  halfWidthM: number;
  halfLengthM: number;
}

export interface GoalDimensionsSpec {
  widthM: number;
  heightM: number;
  depthM: number;
}

export const MAYDAN_3D_PITCH_BOUNDS: PitchZoneBounds = {
  halfWidthM: 19.2,
  halfLengthM: 29.2,
};

export interface SkinningVerificationReport {
  isSkinned: boolean;
  skinnedMeshCount: number;
  rigidMeshCount: number;
  hasMatricesIndices: boolean;
  hasMatricesWeights: boolean;
  skeletonBoneCount: number;
}

export interface RetargetingReport {
  status: 'not-needed' | 'success' | 'partial' | 'failed';
  method: string;
  sourceRigName: string;
  sourceBoneCount: number;
  targetRigName: string;
  targetBoneCount: number;
  mappedBoneCount: number;
  retargetedClipCount: number;
  totalTrackCount: number;
  unmappedTracksCount: number;
  rootMotionHandledCount: number;
  groundCalibrationOffsetM: number;
  warnings: string[];
}

export interface ClipProvenanceMetadata {
  clipName: string;
  category: AnimationCategory;
  originType: AnimationOriginType;
  mappedState: HumanLocomotionState | 'custom';
  sourceLabel: string;
  licenseLabel: string;
  retargeted: boolean;
  sourceRig: string;
  targetRig?: string;
  durationSec: number;
  keyframeCount: number;
  loop: boolean;
  rootMotionMode: 'in-place' | 'root-motion-stripped';
  horizontalDisplacementStrippedM: number;
  referenceSpeedMps: number;
  contactEvents?: AnimationContactEvent[];
}

export interface CharacterAssetMetadata {
  id: string;
  name: string;
  sourceType: 'skinned-humanoid' | 'procedural-rig' | 'glb-import';
  fileName: string | null;
  licenseSummary?: string;
  meshCount: number;
  skeletonCount: number;
  boneCount: number;
  boneNames: string[];
  animationClipNames: string[];
  characterHeightM: number;
  loadedAt: number;
  warnings: string[];
  skinning?: SkinningVerificationReport;
  retargeting?: RetargetingReport;
  clipProvenance?: ClipProvenanceMetadata[];
}

export interface AnimationClipInfo {
  name: string;
  category?: AnimationCategory;
  originType?: AnimationOriginType;
  mappedState: HumanLocomotionState | 'custom';
  durationSec: number;
  weight: number;
  normalizedTime?: number;
  isPlaying: boolean;
  loop: boolean;
  sourceLabel?: string;
  retargeted?: boolean;
  rootMotionMode?: 'in-place' | 'root-motion-stripped';
  referenceSpeedMps?: number;
  contactEvents?: AnimationContactEvent[];
}

export interface AnimationControllerState {
  activeClipName: string | null;
  targetState: HumanLocomotionState;
  blendDurationSec: number;
  playbackSpeed: number;
  effectiveCadenceRatio: number;
  paused: boolean;
  clips: AnimationClipInfo[];
}

export interface FootIKDiagnostics {
  enabled: boolean;
  solverStatus: 'active' | 'disabled' | 'no-leg-chains' | 'error';
  leftFootContact: boolean;
  rightFootContact: boolean;
  leftFootLocked: boolean;
  rightFootLocked: boolean;
  leftFootHeightM: number;
  rightFootHeightM: number;
  pelvisOffsetM: number;
  groundHeightM: number;
  solverIterations: number;
  solverErrorCount: number;
  lastError: string | null;
}

export type BallFsmState =
  | 'CARRIED'
  | 'PASS_FLIGHT'
  | 'TRAPPING'
  | 'SHOT_FLIGHT'
  | 'GOAL'
  | 'OUT_OF_BOUNDS'
  | 'LOOSE';

export interface BallStateSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  possessionState: 'free' | 'controlled' | 'contested' | 'in-flight';
  /** Authoritative strict 7-state ball FSM. */
  fsmState?: BallFsmState;
  ownerActorId: string | null;
  lastTouchActorId: string | null;
  lastEventLabel: string;
  lastContactNormalizedTime: number | null;
  /** Dead-ball lock: true in OUT_OF_BOUNDS or GOAL so no player can carry, snap, or trap until explicit reset. */
  disallowCarry?: boolean;
  /** Ball is securely held at goalkeeper chest height until the next explicit strike/deflection. */
  keeperPossession?: boolean;
  firstTouchCushionSec?: number;
  dribbleTouchCooldownSec?: number;
  heavyTouchRecoverySec?: number;
  activeDribbleStyle?: DribbleStyle | null;
  /** Explicit receiver targeted by the active PASS_FLIGHT. */
  intendedReceiverId?: string | null;
  passStartX?: number;
  passStartZ?: number;
  passTargetX?: number;
  passTargetZ?: number;
  passArrivalTimeSec?: number;
  passElapsedSec?: number;
  /** Remaining cushion-trap window while in TRAPPING state (0.18–0.25s). */
  trapTimerSec?: number;
  trapDurationSec?: number;
  /** Set when a SHOT_FLIGHT crosses a valid goal line inside goal-mouth bounds. */
  goalScoredTeam?: TeamSide | null;
  inGoalNet?: boolean;
}

export interface LocomotionInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  walk?: boolean;
  sprint: boolean;
  jockey: boolean;
  targetWaypoint: { x: number; z: number } | null;
}

export interface LocomotionSnapshot {
  x: number;
  z: number;
  vx: number;
  vz: number;
  speedMps: number;
  maxSpeedMps: number;
  headingDeg: number;
  turnRateDegPerSec: number;
  locomotionState: HumanLocomotionState;
  hasBallControl: boolean;
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballVz: number;
  activeDrillId: FootballDrillId;
  drillTimeSec: number;
  drillStepLabelAr: string;
  drillStepLabelEn: string;
}

export interface ActorSummarySnapshot {
  id: string;
  label: string;
  jerseyNumber: number;
  team: TeamSide;
  role: PlayerRole;
  x: number;
  z: number;
  speedMps: number;
  headingDeg: number;
  locomotionState: HumanLocomotionState;
  activeClipName: string | null;
  hasBall: boolean;
  footIkActive: boolean;
  reactionTag?: AthleteReactionTag;
  headYawDeg?: number;
}

export interface ScenarioPlayerSpec {
  id: string;
  label: string;
  jerseyNumber: number;
  team: TeamSide;
  role: PlayerRole;
  startX: number;
  startZ: number;
  startHeadingDeg: number;
  startsWithBall?: boolean;
}

export interface ScenarioEventCommand {
  id: string;
  timeSec: number;
  actorId: string;
  type: 'move' | 'hold_face' | 'pass' | 'shoot' | 'receive' | 'shield' | 'press' | 'intercept'
    | 'goalkeeper_set' | 'goalkeeper_save' | 'goalkeeper_claim' | 'goalkeeper_punch'
    | 'defender_tackle' | 'defender_block' | 'defender_clear' | 'header' | 'phase_reset';
  targetX?: number;
  targetZ?: number;
  targetActorId?: string;
  pace?: 'walk' | 'jog' | 'sprint' | 'jockey' | 'backward';
  facingDeg?: number;
  powerMps?: number;
  loftMps?: number;
  curveSpin?: number;
  foot?: 'left' | 'right';
  direction?: 'left' | 'right' | 'center' | 'high' | 'low';
  ready?: boolean;
  dribbleStyle?: DribbleStyle;
  passLoftType?: PassLoftType;
  /** Optional grounded pass style. Backheel is constrained to the passer's rear hemisphere. */
  passTechnique?: 'standard' | 'backheel';
  /** Selects a grounded standing challenge or committed slide; defaults to standing. */
  tackleTechnique?: 'standing' | 'slide';
  /** Defaults to scripted/perfect so existing authored Reels retain exact target points. */
  accuracyMode?: 'scripted' | 'simulation';
  weakFoot?: boolean;
  shotType?: ShotTechnique;
  desiredApexM?: number;
  positions?: Array<{ actorId: string; x: number; z: number; headingDeg: number }>;
  noteAr?: string;
  noteEn?: string;
}

export interface ScenarioCameraCue {
  timeSec: number;
  preset: CameraPresetId;
  focusActorId?: string | 'ball' | 'centroid';
  transition?: 'cut' | 'smooth';
  labelAr?: string;
  labelEn?: string;
}

export interface ScenarioMarker {
  timeSec: number;
  labelAr: string;
  labelEn: string;
}

export interface TacticalScenarioDefinition {
  id: string;
  category: 'single-lab' | 'defensive-line' | 'pressing-cover' | 'attacking' | 'transitions';
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  durationSec: number;
  loop: boolean;
  matchFormat?: MatchFormatId;
  homeFormation?: string;
  awayFormation?: string;
  pitchBounds?: PitchZoneBounds;
  goalDimensions?: GoalDimensionsSpec;
  enableTeamCooperation?: boolean;
  /** Enables AI first-time outlets and automatic one-two returns; defaults on only for event-free simulations. */
  enableAutomaticPassing?: boolean;
  /** Enables 1v1 / through-ball keeper rushes; defaults on only for event-free simulations. */
  enableGoalkeeperRushOut?: boolean;
  /** When true, pass/shoot animation wind-up starts 0.22s before scheduled event time so ball releases at exact event time. */
  enableLeadTimeWindup?: boolean;
  ballStart: { x: number; y: number; z: number; ownerActorId?: string | null };
  players: ScenarioPlayerSpec[];
  events: ScenarioEventCommand[];
  cameraCues: ScenarioCameraCue[];
  markers: ScenarioMarker[];
}

export interface ScenarioPlaybackState {
  activeScenarioId: string;
  titleAr: string;
  titleEn: string;
  currentTimeSec: number;
  durationSec: number;
  normalizedProgress: number;
  activeMarkerLabelAr: string;
  activeMarkerLabelEn: string;
  isMultiPlayer: boolean;
  actorCount: number;
  markers: ScenarioMarker[];
}

export type DiagnosticLevel = 'info' | 'warn' | 'error';

export interface DiagnosticLogEntry {
  id: number;
  timestamp: number;
  level: DiagnosticLevel;
  source: string;
  message: string;
}

export interface PerformanceProfileSnapshot {
  preset: PerformanceQualityPreset;
  hardwareScalingLevel: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  ikActiveActors: number;
  estimatedAndroidNote: string;
}

export interface EngineDiagnosticsSnapshot {
  engineBackend: string;
  webglSupported: boolean;
  contextLost: boolean;
  fps: number;
  frameTimeMs: number;
  activeMeshes: number;
  totalVertices: number;
  skeletonCount: number;
  boneCount: number;
  activeClipName: string | null;
  targetState: HumanLocomotionState;
  effectiveCadenceRatio: number;
  groundingStatus: string;
  footIK: FootIKDiagnostics;
  ball: BallStateSnapshot;
  actors: ActorSummarySnapshot[];
  scenario: ScenarioPlaybackState;
  performance: PerformanceProfileSnapshot;
  blendWeights: Record<string, number>;
  locomotion: LocomotionSnapshot;
  asset: CharacterAssetMetadata | null;
  events: DiagnosticLogEntry[];
}


export type ShotTechniqueOneShotState =
  | 'power_shot'
  | 'finesse_shot'
  | 'volley_shot'
  | 'chip_shot'
  | 'dipping_shot'
  | 'penalty_shot'
  | 'free_kick_shot'
  | 'half_volley_shot';

export function isShotTechniqueOneShotState(
  state: FootballOneShotState | HumanLocomotionState | null | undefined
): state is ShotTechniqueOneShotState {
  return state === 'power_shot' ||
    state === 'finesse_shot' ||
    state === 'volley_shot' ||
    state === 'chip_shot' ||
    state === 'dipping_shot' ||
    state === 'penalty_shot' ||
    state === 'free_kick_shot' ||
    state === 'half_volley_shot';
}

export function getShotTechniqueOneShotState(
  technique: ShotTechnique
): ShotTechniqueOneShotState {
  switch (technique) {
    case 'power': return 'power_shot';
    case 'finesse': return 'finesse_shot';
    case 'volley': return 'volley_shot';
    case 'chip': return 'chip_shot';
    case 'dipping': return 'dipping_shot';
    case 'penalty': return 'penalty_shot';
    case 'free-kick': return 'free_kick_shot';
    case 'half-volley': return 'half_volley_shot';
  }
}
