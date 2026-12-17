export type HqLanguage = 'ar' | 'en';

export type HqSubTab = 'floor' | 'desk' | 'projects' | 'growth' | 'memory';

export type AgentId =
  | 'tariq'
  | 'karim'
  | 'samer'
  | 'zain'
  | 'laith'
  | 'fadi'
  | 'omar'
  | 'rami'
  | 'bassel';

export type AgentStatus =
  | 'idle'
  | 'working'
  | 'debating'
  | 'reviewing'
  | 'rejected'
  | 'approved';

export type HqFormatId =
  | 'tactical_breakdown'
  | 'pitch_roast'
  | 'iq_freeze_test'
  | 'pro_hot_take';

export type HqFormatChoice = 'auto' | HqFormatId;

export type HqPitchType = '5v5' | '6v6' | '7v7' | '8v8';
export type HqPitchChoice = 'auto' | HqPitchType;

/**
 * Exact real sequential 5-stage production pipeline:
 * 1. planning_tactics (Tariq & Samer)
 * 2. hook_script (Dr. Karim, Zain & Laith)
 * 3. blueprint_3d (Omar & Rami — Unified Scenes JSON)
 * 4. fadi_qa (Fadi QA — <88 triggers real retry loop back to stages 2 & 3, max 2 retries)
 * 5. audio_publish (Bassel — real per-scene TTS audio + publishing pack)
 */
export type PipelineStageId =
  | 'planning_tactics'
  | 'hook_script'
  | 'blueprint_3d'
  | 'fadi_qa'
  | 'audio_publish';

export interface AgentProfile {
  id: AgentId;
  nameAr: string;
  nameEn: string;
  roleAr: string;
  roleEn: string;
  bioAr: string;
  bioEn: string;
  accentHex: string;
  stageNumber: 1 | 2 | 3 | 4 | 5;
}

export interface BlueprintPlayerMove {
  id: string;
  team: 'gold' | 'opponent';
  role: string;
  from: [number, number];
  to: [number, number];
}

export type PassType =
  | 'ground'
  | 'through'
  | 'lofted_long'
  | 'curved_cross'
  | 'shot'
  | 'dribble';

export interface BlueprintBallMove {
  from: [number, number];
  to: [number, number];
  arc: 'ground' | 'curved' | 'lob' | 'shot';
  passType?: PassType;
  /** Realistic Long Ball Physics: enables smooth parabolic Y-elevation + grounded moving shadow */
  isLofted?: boolean;
  /** Peak vertical elevation in pitch units (typical 10..26 when isLofted is true) */
  arcHeight?: number;
  /** Lateral curve bend in pitch units (positive = right bend, negative = left bend) */
  curveOffset?: number;
}

export type BlueprintVfxType =
  | 'cover_shadow'
  | 'pressure_zone'
  | 'space_zone'
  | 'curved_arrow'
  | 'rewind_effect'
  | 'red_zone'
  | 'gold_arrow'
  | 'emerald_run'
  | 'highlight_ring'
  | 'quiz_options';

export interface BlueprintVfx {
  type: BlueprintVfxType;
  target: [number, number];
  /** Optional origin coordinate for arrows & cover-shadow triangles */
  from?: [number, number];
  /** Optional radius for pressure_zone / space_zone / highlight_ring */
  radius?: number;
  /** Optional directional angle in degrees for cover_shadow cone */
  angleDeg?: number;
  /** Optional spread angle in degrees for cover_shadow cone */
  spreadDeg?: number;
  /** Optional lateral bend for curved_arrow */
  curveOffset?: number;
  label: string;
}

export type BlueprintSfxType = 'kick' | 'whoosh' | 'freeze_hit' | 'net_goal' | 'rewind';

export interface SceneCameraView {
  angle: string;
  zoom: number;
  focusTarget: [number, number];
  pitchTilt?: number;
}

export interface SceneAnimationData {
  players: BlueprintPlayerMove[];
  ball: BlueprintBallMove;
  passType: PassType;
  vfx: BlueprintVfx[];
  /** Fast Rewind Effect when transitioning from a tactical mistake scene into the solution */
  isRewindTransition?: boolean;
}

/**
 * Unified Scene schema binding narration, on-screen overlay, camera view,
 * realistic 3D animation/VFX data, and measured real audio duration into one atomic unit.
 */
export interface BlueprintScene {
  sceneId: string;
  startSec: number;
  endSec: number;
  /** Exact duration in seconds measured from generated TTS audio for this scene */
  actualAudioDuration?: number;
  narrationText: string;
  overlayText: string;
  cameraView: SceneCameraView;
  animationData: SceneAnimationData;
  // Legacy / bilingual direct fields kept in lockstep for seamless AR/EN switching & bridge compatibility
  cameraAngle: string;
  zoomTarget: [number, number];
  players: BlueprintPlayerMove[];
  ball: BlueprintBallMove;
  vfx: BlueprintVfx[];
  captionAR: string;
  captionEN: string;
  voiceAR: string;
  voiceEN: string;
  deliveryCueAR: string;
  deliveryCueEN: string;
  sfx: BlueprintSfxType[];
  isRewindTransition?: boolean;
}

export interface MaydanBlueprint {
  id: string;
  pitchType: HqPitchType;
  format: HqFormatId;
  /** Dynamic total duration (typically 15s to 50s+, driven by real scene audio durations) */
  durationSec: number;
  freezeAtSec: number;
  scenes: BlueprintScene[];
}

export interface QaRubricScore {
  skipKiller: number;      // /20
  humanityAntiAi: number;  // /20
  visualPacing: number;    // /15
  tacticalAccuracy: number;// /15
  seamlessLoop: number;    // /15
  shareCommentHook: number;// /15
  total: number;           // /100
}

export interface QaEvaluationResult {
  passed: boolean;
  rubric: QaRubricScore;
  issuesAr: string[];
  issuesEn: string[];
  blacklistHitsAr: string[];
  blacklistHitsEn: string[];
  rhythmWarnings: string[];
  verdictAr: string;
  verdictEn: string;
  targetAgent: 'zain' | 'laith' | 'samer' | 'omar';
  fixInstructionsAr: string;
  fixInstructionsEn: string;
}

export interface RevisionRound {
  version: number;
  timestamp: number;
  scriptAR: string;
  scriptEN: string;
  score: QaRubricScore;
  passed: boolean;
  issues: string[];
  blacklistHits: string[];
  fadiNoteAr: string;
  fadiNoteEn: string;
  laithFixSummaryAr: string;
  laithFixSummaryEn: string;
}

export interface SfxCueItem {
  timeMs: number;
  sfx: BlueprintSfxType;
  labelAr: string;
  labelEn: string;
}

export interface HqPublishPack {
  coverA_AR: string;
  coverB_AR: string;
  coverA_EN: string;
  coverB_EN: string;
  captionAR: string;
  captionEN: string;
  pinnedCommentAR: string;
  pinnedCommentEN: string;
  hashtagsAR: string[];
  hashtagsEN: string[];
}

export interface InstagramMetrics {
  skipRatePct: number;
  avgRetentionPct: number;
  shares: number;
  comments: number;
  views: number;
  loggedAt: number;
}

export type HqProjectStatus = 'pending_ceo' | 'approved' | 'rejected';

export interface WarRoomMessage {
  id: string;
  agentId: AgentId;
  stage: PipelineStageId | 'ceo_order';
  tone: 'normal' | 'debate' | 'reject' | 'approve' | 'ceo';
  textAr: string;
  textEn: string;
  timestamp: number;
}

export interface HqVideoProject {
  id: string;
  createdAt: number;
  updatedAt: number;
  status: HqProjectStatus;
  titleAr: string;
  titleEn: string;
  pitchType: HqPitchType;
  format: HqFormatId;
  psychologyAngleAr: string;
  psychologyAngleEn: string;
  tacticalSummaryAr: string;
  tacticalSummaryEn: string;
  hookCandidatesAr: string[];
  hookCandidatesEn: string[];
  selectedHookAr: string;
  selectedHookEn: string;
  loopBridgeAr: string;
  loopBridgeEn: string;
  qaScore: QaRubricScore;
  qaRounds: number;
  revisions: RevisionRound[];
  warRoomLog: WarRoomMessage[];
  blueprint: MaydanBlueprint;
  sfxTimeline: SfxCueItem[];
  publishPack: HqPublishPack;
  geometryChecksPassed: boolean;
  geometryNotes: string[];
  audioLanguageGenerated?: HqLanguage;
  ceoBrief?: string;
  ceoNotes?: string[];
  rejectionReason?: string;
  instagramMetrics?: InstagramMetrics;
}

export interface CompanyMemoryItem {
  id: string;
  projectId?: string;
  titleAr: string;
  titleEn: string;
  hookAr: string;
  hookEn: string;
  pitchType: HqPitchType;
  format: HqFormatId;
  outcome: 'produced' | 'approved' | 'rejected';
  qaScore: number;
  reasonAr?: string;
  reasonEn?: string;
  createdAt: number;
}

export interface GrowthBrainSummary {
  loggedVideosCount: number;
  avgSkipRatePct: number | null;
  avgRetentionPct: number | null;
  totalShares: number;
  bestFormat: HqFormatId | null;
  bestFormatAvgShares: number;
  lowestSkipFormat: HqFormatId | null;
  lowestSkipRatePct: number | null;
  tariqRecommendationAr: string;
  tariqRecommendationEn: string;
  promptInjectionSummary: string;
}

/** Stage 1 Output: Tariq & Coach Samer (Planning & Tactics) */
export interface Stage1PlanOutput {
  titleAr: string;
  titleEn: string;
  pitchType: HqPitchType;
  format: HqFormatId;
  tacticalPlanAr: string;
  tacticalPlanEn: string;
  keySequenceBeatsAr: string[];
  keySequenceBeatsEn: string[];
  psychologyAngleAr: string;
  psychologyAngleEn: string;
  hookCandidatesAr: string[];
  hookCandidatesEn: string[];
  tariqMessageAr: string;
  tariqMessageEn: string;
  samerMessageAr: string;
  samerMessageEn: string;
}

export interface Stage2SceneDraft {
  sceneId: string;
  estimatedDurationSec: number;
  tacticalBeatAr: string;
  tacticalBeatEn: string;
  overlayTextAr: string;
  overlayTextEn: string;
  narrationTextAr: string;
  narrationTextEn: string;
  deliveryCueAR: string;
  deliveryCueEN: string;
  isMistakeToFixTransition?: boolean;
  needsLoftedLongBall?: boolean;
}

/** Stage 2 Output: Dr. Karim, Zain & Laith (Hook & Script) */
export interface Stage2ScriptOutput {
  estimatedTotalSec: number;
  freezeAtSec: number;
  selectedHookAr: string;
  selectedHookEn: string;
  loopBridgeAr: string;
  loopBridgeEn: string;
  tacticalSummaryAr: string;
  tacticalSummaryEn: string;
  scenes: Stage2SceneDraft[];
  karimMessageAr: string;
  karimMessageEn: string;
  zainMessageAr: string;
  zainMessageEn: string;
  laithMessageAr: string;
  laithMessageEn: string;
  laithFixSummaryAr: string;
  laithFixSummaryEn: string;
}

export interface Stage5PublishOutput {
  sfxTimeline: SfxCueItem[];
  publishPack: HqPublishPack;
  basselMessageAr: string;
  basselMessageEn: string;
}

export interface PipelineCheckpoint {
  runId: string;
  pitchChoice: HqPitchChoice;
  formatChoice: HqFormatChoice;
  ceoBrief?: string;
  audioLanguage: HqLanguage;
  nextStage: PipelineStageId;
  qaRound: number;
  planData?: Stage1PlanOutput;
  scriptData?: Stage2ScriptOutput;
  blueprintData?: MaydanBlueprint;
  geometryNotes?: string[];
  qaData?: QaEvaluationResult;
  revisions: RevisionRound[];
  warRoomLog: WarRoomMessage[];
}

export interface HqState {
  version: 2;
  projects: HqVideoProject[];
  memory: CompanyMemoryItem[];
  warRoomFeed: WarRoomMessage[];
  selectedProjectId: string | null;
}
