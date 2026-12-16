export type HoloLang = 'en' | 'ar';

export type HoloPitchFormat = '5v5' | '6v6' | '7v7' | '8v8' | '11v11';

export type HoloPitchTheme = 'maydan_obsidian' | 'dark_slate';

export type HoloCameraMode = 'auto' | 'fpv' | 'xray' | 'broadcast' | 'closeup';

export type HoloAspectMode = '9:16' | '16:9';

export type HoloPlaybackSpeed = 0.25 | 0.5 | 1.0;

export type HoloScenarioId =
  | 's1_dribble_curl'
  | 's2_shot_duel'
  | 's3_press_escape'
  | 's4_weak_side_7v7'
  | 's5_messi_10_dna'
  | 's6_magic_half_turn'
  | 'custom_import';

export type TeamSide = 'user' | 'opponent' | 'gk_user' | 'gk_opponent';

export type CloneKind = 'none' | 'wrong_red' | 'optimal_green';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type HoloAudioEventKind =
  | 'pass'
  | 'strike'
  | 'freeze_drop'
  | 'crane_swoosh'
  | 'tick'
  | 'heartbeat'
  | 'net'
  | 'woodwork'
  | 'whistle'
  | 'alert_hit'
  | 'error_buzzer'
  | 'rewind_zip'
  | 'swoosh'
  | 'cta_chime';

export const HOLOSIM_COLORS = {
  pitch: '#0B132B',
  pitchHex: 0x0b132b,
  obsidianBg: '#050608',
  obsidianBgHex: 0x050608,
  obsidianApron: '#050608',
  obsidianApronHex: 0x050608,
  obsidianStripeEven: '#101215',
  obsidianStripeOdd: '#15181C',
  obsidianVignetteEdge: '#0A0C0E',
  obsidianPlayerCore: '#111317',
  obsidianPlayerCoreHex: 0x111317,
  crimsonPlayerCore: '#1F0A0C',
  crimsonPlayerCoreHex: 0x1f0a0c,
  silverLine: '#9CA3AF',
  silverLineHex: 0x9ca3af,
  goalpostWhite: '#CBD5E1',
  goalpostWhiteHex: 0xcbd5e1,
  solution: '#34C759',
  solutionHex: 0x34c759,
  mintTurfContrast: '#5EEAD4',
  mintTurfContrastHex: 0x5eead4,
  danger: '#FF3B30',
  dangerHex: 0xff3b30,
  gold: '#FFD60A',
  goldHex: 0xffd60a,
  userCyan: '#38BDF8',
  userCyanHex: 0x38bdf8,
  userWhite: '#FFFFFF',
  userWhiteHex: 0xffffff,
} as const;

export interface PitchDimensions {
  format: HoloPitchFormat;
  length: number;
  width: number;
  goalWidth: number;
  goalHeight: number;
  goalDepth: number;
  penaltyLength: number;
  penaltyWidth: number;
  goalAreaLength: number;
  goalAreaWidth: number;
  centerCircleRadius: number;
  penaltySpotDist: number;
  cornerArcRadius: number;
}

export interface LegIKSolution {
  hipPitch: number;
  kneeFlexion: number;
  anklePitch: number;
  pelvisDrop: number;
  footWorldY: number;
  isStance: boolean;
}

export interface StrikePoseInput {
  active: boolean;
  phase: number;
  foot: 'right' | 'left';
  power: number;
  style?: 'standard' | 'r2_curler';
}

export interface BiomechanicsPose {
  pelvisY: number;
  pelvisYaw: number;
  torsoPitch: number;
  torsoBank: number;
  shoulderYaw: number;
  chestBreath: number;
  headYaw: number;
  headPitch: number;
  leftLeg: LegIKSolution;
  rightLeg: LegIKSolution;
  leftShoulderPitch: number;
  leftShoulderRoll: number;
  leftElbowFlexion: number;
  rightShoulderPitch: number;
  rightShoulderRoll: number;
  rightElbowFlexion: number;
  stridePhase: number;
  lodSimplified: boolean;
  gkDiveAngle: number;
  gkDiveReach: number;
  gkKBlock: number;
}

export interface PlayerFrameState {
  id: string;
  number: number;
  team: TeamSide;
  isFocalYou?: boolean;
  cloneKind?: CloneKind;
  position: Vec3;
  velocity: Vec3;
  acceleration: Vec3;
  yaw: number;
  angularVelocity: number;
  speed: number;
  stridePhase: number;
  scanYawOffset: number;
  lookAtTarget: Vec3;
  strike: StrikePoseInput;
  bodyFeintRoll: number;
  highlightGold?: boolean;
  isOpenTarget?: boolean;
  dangerRing?: boolean;
  badgeKey?: 'you' | 'press' | 'wrong' | 'optimal' | 'red_x' | 'statue' | null;
  gkDiveDir?: number;
  gkDiveProgress?: number;
  gkIsKBlock?: boolean;
  visible?: boolean;
  opacityScale?: number;
  kineticTurnActive?: boolean;
  walkCalmMode?: boolean;
  burstAccel?: boolean;
  deceptionTorsoYawRad?: number;
}

export interface BallFrameState {
  position: Vec3;
  velocity: Vec3;
  spin: Vec3;
  rollQuatAxis: Vec3;
  rollAngleDelta: number;
  auraMode: 'cyan' | 'green' | 'gold' | 'red';
  inFlight: boolean;
  trailPoints: Vec3[];
}

export interface NetRippleEvent {
  active: boolean;
  goalSide: 'right' | 'left';
  impactLocal: Vec3;
  strength: number;
  timeSinceImpact: number;
}

export interface WoodworkEvent {
  active: boolean;
  goalSide: 'right' | 'left';
  impactPoint: Vec3;
  vibrationTime: number;
  strength: number;
}

export interface VisionConeOverlay {
  origin: Vec2;
  yaw: number;
  fovRad: number;
  range: number;
  color: 'red' | 'green';
  opacity: number;
}

export interface BlindSpotPocketOverlay {
  center: Vec2;
  radiusX: number;
  radiusZ: number;
  yaw: number;
  opacity: number;
  labelKey?: 'blindSpot' | null;
}

export interface MomentumVectorOverlay {
  origin: Vec2;
  velocity: Vec2;
  color: 'red' | 'green' | 'gold';
  opacity: number;
}

export interface TacticalArcOverlay {
  points: Vec3[];
  color: 'gold' | 'green' | 'red';
  opacity: number;
  tapered?: boolean;
}

export interface ImpossibleLaneOverlay {
  points: Vec3[];
  widthM: number;
  opacity: number;
  pulsePhase: number;
}

export interface TelemetryFrame {
  visionCones: VisionConeOverlay[];
  blindSpots: BlindSpotPocketOverlay[];
  momentumVectors: MomentumVectorOverlay[];
  tacticalArcs: TacticalArcOverlay[];
  passingTriangles?: Array<[Vec2, Vec2, Vec2]>;
  impossibleLanes?: ImpossibleLaneOverlay[];
}

export interface CameraBeat {
  mode: Exclude<HoloCameraMode, 'auto'>;
  focalPlayerId: string;
  customPos?: Vec3;
  customLookAt?: Vec3;
  customFovDeg?: number;
  transitionDurationSec?: number;
  isBulletTime?: boolean;
  craneProgress?: number;
  fpvHalfTurnOffset?: number;
  fpvShoulderScanOffset?: number;
  orbit?: {
    targetPlayerId: string | 'ball';
    degrees: number;
    progress: number;
    radius?: number;
    height?: number;
  };
  chase?: {
    target: 'ball' | string;
    behindPlayerId: string;
    offset: Vec3;
    progress: number;
  };
}

export interface DecisionCountdownState {
  active: boolean;
  remainingSec: number;
  totalSec: number;
  promptKey: 'whereDoYouPass';
  customTextEn?: string;
  customTextAr?: string;
}

export interface MagicTouchOverlayState {
  edgeFlashRedOpacity: number;
  rewindFlashGoldOpacity: number;
  vignetteDarkOpacity: number;
  topBadgeTextAr?: string;
  topBadgeTextEn?: string;
  topBadgeVariant?: 'danger' | 'gold';
  bottomCaptionAr?: string;
  bottomCaptionEn?: string;
  showRedXStamp?: boolean;
  showCtaSaveCard?: boolean;
  ctaPulse?: number;
}

export interface ScenarioFrame {
  simTime: number;
  duration: number;
  timeScaleOverride: number | null;
  players: PlayerFrameState[];
  ball: BallFrameState;
  telemetry: TelemetryFrame;
  autoCamera: CameraBeat;
  countdown: DecisionCountdownState | null;
  tunnelVisionIntensity: number;
  netRipple: NetRippleEvent | null;
  woodwork: WoodworkEvent | null;
  calloutBadge: 'save' | 'goal' | 'post' | 'multiverse' | 'bulletTime' | null;
  soundCue:
    | 'none'
    | 'whistle'
    | 'strike'
    | 'net'
    | 'woodwork'
    | 'tick'
    | 'alert_hit'
    | 'error_buzzer'
    | 'rewind_zip'
    | 'swoosh'
    | 'cta_chime';
  phaseLabelKey: string;
  scriptSpeedOverride?: number | null;
  ballRadiusOverrideM?: number;
  magicOverlay?: MagicTouchOverlayState | null;
}

export interface ImportedPlayerCoord {
  id: string;
  number: number;
  team: TeamSide;
  xNorm: number;
  zNorm: number;
}

export interface ImportedFormation {
  name: string;
  pitchFormat: HoloPitchFormat;
  players: ImportedPlayerCoord[];
}

export interface HoloSimConfig {
  scenarioId: HoloScenarioId;
  pitchFormat: HoloPitchFormat;
  pitchTheme: HoloPitchTheme;
  cameraMode: HoloCameraMode;
  aspectMode: HoloAspectMode;
  lang: HoloLang;
  speed: HoloPlaybackSpeed;
  multiverseEnabled: boolean;
  decisionTimerEnabled: boolean;
  visorEnabled: boolean;
  liteCaptureMode: boolean;
  audioEnabled: boolean;
  hideUi: boolean;
  fpvTargetPlayerId: string | null;
  customFormation: ImportedFormation | null;
  activeScriptText: string;
  scriptActive: boolean;
}

export interface HoloSimHudSnapshot {
  simTime: number;
  duration: number;
  playing: boolean;
  frozen: boolean;
  fps: number;
  suggestLiteCapture: boolean;
  tunnelVisionIntensity: number;
  countdown: DecisionCountdownState | null;
  calloutBadge: ScenarioFrame['calloutBadge'];
  phaseLabelKey: string;
  activeFpvPlayerNumber: number | null;
  activeCameraResolved: Exclude<HoloCameraMode, 'auto'>;
  isSoftwareGl: boolean;
  webglError: string | null;
  activeScriptCommandCount: number;
  magicOverlay?: MagicTouchOverlayState | null;
}

export interface ShareCodePayload {
  v: 1;
  sc: HoloScenarioId;
  pf: HoloPitchFormat;
  pt?: HoloPitchTheme;
  cm: HoloCameraMode;
  ar: HoloAspectMode;
  lg: HoloLang;
  t: number;
  sp: HoloPlaybackSpeed;
  mv: boolean;
  dt: boolean;
  vs: boolean;
  fp?: string | null;
  cf?: ImportedFormation | null;
  sr?: string | null;
}
