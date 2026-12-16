import { GeminiTtsVoiceId } from '../audio/geminiVoices';

export type PitchFormat = '5v5' | '6v6' | '7v7' | '11v11';
export type ReelLanguage = 'ar' | 'en';
export type PacingMode = 'fast_shock' | 'luxury_calm';
export type EndingMode = 'save_share' | 'debate_5050';
export type ExportAspectRatio = '9:16' | '16:9';

export type ViralAngleId =
  | 'hidden_trap'
  | 'defender_error'
  | 'tight_space_3s'
  | 'last_min_5050';

export interface BrandPack {
  id: string;
  name: string;
  clientLabel: string;
  handle: string;
  taglineAr: string;
  taglineEn: string;
  bgCanvas: string;
  surfacePanel: string;
  pitchStripeEven: string;
  pitchStripeOdd: string;
  pitchLineColor: string;
  accentGold: string;
  accentGlow: string;
  opponentSlate: string;
  errorColor: string;
  successColor: string;
  watermarkOpacity: number;
  logoDataUrl?: string;
  isBuiltIn?: boolean;
  updatedAt: number;
}

export interface MatchCutSpec {
  imageDataUrl: string;
  durationSec: number; // typically 1.5..2.8s intro freeze/clip before 3D cut
  badgeTextAr?: string;
  badgeTextEn?: string;
}

export interface HookGateIssue {
  id: string;
  severity: 'error' | 'warn' | 'pass';
  labelAr: string;
  labelEn: string;
  fixHintAr?: string;
}

export interface HookGateReport {
  passed: boolean;
  score: number; // 0..100
  hookWordCount: number;
  maxBeatGapSec: number;
  hasOpeningPunch: boolean;
  hasDeadAirRisk: boolean;
  issues: HookGateIssue[];
}

export type PillarId =
  | 'formations'
  | 'off_ball'
  | 'decision_making'
  | 'pressing_transitions'
  | 'roles_triangles'
  | 'errors_set_pieces'
  | 'match_crises';

export type CognitiveFormat =
  | 'صدمة خطأ وحل'
  | 'فخ تكتيكي'
  | 'مقارنة بين قرارين أو خطتين'
  | 'سيناريو إنقاذ أزمة أثناء المباراة'
  | 'كشف سر بصري'
  | 'محتوى تحليلي'
  | 'نقاش كروي جدلي حقيقي';

export type EvidenceTier =
  | 'مثبتة ببيانات أداء الحساب'
  | 'مدعومة بأسئلة وتعليقات الجمهور'
  | 'موضوع دائم الاهتمام (Evergreen)'
  | 'توجه حديث متحقق منه بمصدر'
  | 'فرضية إبداعية تحتاج اختباراً'
  | 'طلب غير متحقق منه مباشرة';

export type DuplicateStatus = 'جديدة' | 'مشابهة' | 'مكررة' | 'تحتاج تطويراً';

export type IdeaStatus =
  | 'فكرة جديدة'
  | 'قيد التقييم'
  | 'مقبول'
  | 'يحتاج تعديلاً'
  | 'يحتاج مراجعة تكتيكية'
  | 'جاهز للإنتاج'
  | 'تم إنتاجه'
  | 'تم نشره'
  | 'تم تحليل أدائه'
  | 'مرفوض';

export type HookPattern =
  | 'كشف غير متوقع'
  | 'خطأ شائع ومكلف'
  | 'سؤال وموقف يثير الفضول'
  | 'مقارنة حاسمة بين خيارين'
  | 'مشكلة يعيشها اللاعب بالملعب'
  | 'نتيجة تكتيكية صادمة'
  | 'إعادة تفسير موقف مألوف';

export type GoalType = 'مشاركة' | 'حفظ' | 'تعليقات' | 'متابعة';

export interface IdeaFingerprint {
  topic: string;
  problem: string;
  angle: string;
  hookStructure: string;
  finalPayoff: string;
}

export interface DemandDiscovery {
  footballProblem: string;
  audienceReason: string;
  practicalBenefit: string;
  evidenceTier: EvidenceTier;
  evergreenOrSeasonal: 'دائم الاهتمام' | 'موسمي / مرتبط بمباريات';
  archiveSimilaritySummary: string;
}

export interface ScoreCriterion {
  key:
    | 'audienceRelevance'
    | 'angleOriginality'
    | 'hookStoppingPower'
    | 'tacticalValue'
    | 'retentionArchitecture'
    | 'shareSavePotential'
    | 'followerConversion'
    | 'visual3dFeasibility';
  label: string;
  score: number;
  maxScore: number;
  reason: string;
}

export interface TacticalGateResult {
  passed: boolean;
  issues: string[];
  summary: string;
}

export interface ScoreBreakdown {
  total: number;
  label: string;
  criteria: ScoreCriterion[];
  tacticalGate: TacticalGateResult;
  calibratedFromAccountData: boolean;
}

export interface DuplicateCheckResult {
  status: DuplicateStatus;
  similarityScore: number;
  matchedIdeaId: string | null;
  matchedIdeaTitle: string | null;
  dimensionScores: {
    topic: number;
    problem: number;
    angle: number;
    hookStructure: number;
    finalPayoff: number;
  };
  suggestedNewAngle: string | null;
  checkedMode: 'offline-local' | 'hybrid-semantic';
}

export interface HookCandidate {
  id: string;
  pattern: HookPattern;
  text: string;
  wordCount: number;
  scores: {
    speedUnder3s: number;
    problemClarity: number;
    curiosityPull: number;
    promiseClarity: number;
    contentFit: number;
    promiseHonesty: number;
  };
  totalScore: number;
  hasCliche: boolean;
  clicheDetected: string | null;
  promisePayoffPassed: boolean;
  promisePayoffReason: string;
  selectionReason: string;
}

export interface HookLabResult {
  candidates: HookCandidate[];
  selectedHookId: string;
  winnerReason: string;
}

export type TacticalMoveId =
  | 'third_man_combination'
  | 'fullback_overlap'
  | 'central_channel_lock'
  | 'touchline_pressing_trap'
  | 'blind_side_ghost_run'
  | 'cover_shadow_escape'
  | 'morph_321_to_222'
  | 'rest_defense_4man_wall'
  | 'corner_near_post_flick'
  | 'kickoff_direct_diagonal'
  | 'throw_in_overload'
  | 'split_cb_buildup'
  | 'half_space_cutback'
  | 'inverted_winger_pin'
  | 'false9_drop_space_attack'
  | 'high_line_offside_trap'
  | 'counter_press_5sec'
  | 'diamond_rotation_121'
  | 'back_post_isolation'
  | 'switch_of_play_diagonal'
  | 'decoy_run_opening_lane'
  | 'flank_2v1_overload'
  | 'goalkeeper_plus_one'
  | 'box_midfield_superiority'
  | 'mid_block_compact_shift'
  | 'fast_vertical_counter_3v2'
  | 'wall_pass_give_and_go'
  | 'underlap_inside_channel'
  | 'free_kick_decoy_wall'
  | 'rest_defense_pivot_anchor'
  | 'pressing_cue_bad_backpass'
  | 'double_pivot_screen';

export type VaultCategoryId =
  | 'tournaments'
  | 'pov_freeze'
  | 'blame_shift'
  | 'myth_busting'
  | 'sunday_league'
  | 'star_micro';

export interface ActorTrackSpec {
  tokenId: string;
  team?: 'gold' | 'opponent';
  label?: string;
  aboveLabel?: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  control?: { x: number; y: number };
  arrowColor?: 'gold' | 'emerald' | 'red' | 'white';
  dashed?: boolean;
  spotlight?: boolean;
  danger?: boolean;
}

export interface PovChoiceMarker {
  key: 'A' | 'B' | 'C';
  x: number;
  y: number;
  labelAr: string;
  labelEn: string;
  correct?: boolean;
}

export interface BallTrajectorySpec {
  from: { x: number; y: number };
  to: { x: number; y: number };
  control?: { x: number; y: number };
  loftZ?: number;
  color?: 'gold' | 'emerald' | 'white';
  triggerNetRipple?: boolean;
}

export interface SceneTokenOverride {
  id: string;
  x?: number;
  y?: number;
  /** '' = بدون رقم (blank/no number), or '1'..'11' */
  label?: string;
}

export interface SceneZoneBoxSpec {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  tone: 'red' | 'emerald' | 'gold';
  labelAr: string;
  labelEn: string;
}

export interface SceneTurfBadgeSpec {
  x: number;
  y: number;
  textAr: string;
  textEn: string;
  tone: 'red' | 'emerald' | 'gold';
}

export interface SceneTacticalLineSpec {
  from: { x: number; y: number };
  to: { x: number; y: number };
  color: 'gold' | 'emerald' | 'red' | 'white';
  dashed?: boolean;
  width?: number;
}

export interface SceneKeyframePlan {
  id: string;
  index: number;
  phaseLabel: string;
  retentionBeat:
    | 'Hook فوري'
    | 'Open Loop'
    | 'Pattern Interrupt'
    | 'كشف تدريجي'
    | 'Micro Payoff'
    | 'تصعيد بصري'
    | 'Final Payoff + جدل 50/50';
  startSec: number;
  endSec: number;
  voiceLine: string;
  onScreenText: string;
  onScreenTone: 'gold' | 'red' | 'emerald' | 'white';
  visualDirection: string;
  ballAndSpaceNotes: string;
  cameraNote: string;
  transitionNote: string;
  moveId: TacticalMoveId;
  visualShiftTrigger: string;
  sfxCue: 'pass' | 'whistle' | 'whoosh' | 'impact' | 'none';
  tokenOverrides?: SceneTokenOverride[];
  customArrow?: { fromX: number; fromY: number; toX: number; toY: number; color: 'gold' | 'emerald' | 'red' } | null;
  ballTarget?: { fromX: number; fromY: number; toX: number; toY: number; loftZ?: number } | null;
  /** Dynamic per-beat actor trajectories (position-locked star runs, custom script runs, defender shifts) */
  actorTracks?: ActorTrackSpec[];
  /** Token IDs under cinema spotlight (dims non-involved tokens smoothly for instant eye focus) */
  spotlightIds?: string[];
  /** Interactive POV A/B/C decision freeze markers rendered directly on the 3D turf */
  povChoices?: PovChoiceMarker[];
  /** Curved Bezier/Magnus ball pass or shot trajectory with optional net ripple */
  ballTrajectory?: BallTrajectorySpec | null;
  /** Explicit per-scene glowing 3D turf zones (trap danger box, empty weak-side corridor) */
  zoneBoxes?: SceneZoneBoxSpec[];
  /** Explicit pulsing 3D turf badges (e.g. 3 ضد 1, مساحة فارغة) */
  turfBadges?: SceneTurfBadgeSpec[];
  /** Tactical connecting lines on turf (pressing nets, formation shape links) */
  tacticalLines?: SceneTacticalLineSpec[];
  /** Hide or park the ball cleanly on summary/save-card beats */
  hideBall?: boolean;
  cameraZoom?: number;
  cameraFocus?: { x: number; y: number };
  /** Dynamic 3D elevation pitch in degrees (44 = close broadcast low angle, 68 = full-pitch wide crane) */
  cameraPitchDeg?: number;
  /** Horizontal broadcast swing/orbit angle in degrees (-14..+14) */
  cameraYawDeg?: number;
  /** Cinematic pitch lean/bank tilt in degrees (-6..+6) */
  cameraRollDeg?: number;
  /** Smoothly track the live ball coordinates during switches and shots */
  cameraFollowBall?: boolean;
  /** Subtle micro camera impact shake when a shot hits the net */
  goalImpactShake?: boolean;
  /** Smoothly ease camera back toward Beat 1 framing in final 0.55s for seamless >100% looping */
  seamlessLoopOut?: boolean;
  /** Optional 3-step Pause & Save checklist card rendered cleanly on the beat */
  saveChecklistAr?: string[];
  saveChecklistEn?: string[];
  showCoverShadow?: boolean;
  showHalfSpace?: boolean;
  rewindEffect?: boolean;
  // Parallel English Dual-Channel fields (same 3D moveId & trajectories)
  phaseLabelEn?: string;
  voiceLineEn?: string;
  onScreenTextEn?: string;
  endSecEn?: number;
}

export interface EnglishHookCandidate {
  id: string;
  patternEn: string;
  text: string;
}

export interface EnglishProductionPack {
  title: string;
  targetAudienceAndPitch: string;
  selectedHook: string;
  hookCandidates: EnglishHookCandidate[];
  fullVoiceoverScript: string;
  voiceAndSfxDirection: string;
  finalRevealAndSaveRule: {
    revealBeat: string;
    ruleLine1: string;
    ruleLine2: string;
  };
  thumbnailConcept: {
    headline: string;
    visualComposition: string;
  };
  captionAndHashtags: {
    caption: string;
    hashtags: string[];
  };
  debateQuestion5050: string;
}

export interface EnglishIdeaSummary {
  title: string;
  hookPreview: string;
  problemSummary: string;
  tacticalSolution: string;
}

export type PlayerReelMode = 'play_like' | 'style_vs_style' | 'small_sided' | 'micro_weapon';

export interface PlayerAssetRecord {
  playerId: string;
  dataUrl: string;
  source:
    | 'thesportsdb-cutout'
    | 'thesportsdb-thumb'
    | 'wikipedia'
    | 'manual-upload'
    | 'clipboard';
  isCutout: boolean;
  width: number;
  height: number;
  updatedAt: number;
}

export type PlayerSignatureVisualKind =
  | 'r2_curl'
  | 'low_driven'
  | 'cover_shadow'
  | 'through_ball'
  | 'press_escape'
  | 'overlap_cross'
  | 'sweeper_angle';

export interface PlayerOverlaySpec {
  mode: PlayerReelMode;
  playerId: string;
  playerNameAr: string;
  playerNameEn: string;
  positionCode: string;
  jerseyNumber: number;
  subtitleAr: string;
  subtitleEn: string;
  signatureVisual: PlayerSignatureVisualKind;
  ruleBulletsAr: [string, string, string];
  ruleBulletsEn: [string, string, string];
  /** Clean 1.8s minimal hairline broadcast bar instead of giant overlapping portrait cards */
  minimalBroadcastIntro?: boolean;
  comparePlayerId?: string;
  comparePlayerNameAr?: string;
  comparePlayerNameEn?: string;
  compareJerseyNumber?: number;
  compareSubtitleAr?: string;
  compareSubtitleEn?: string;
}

export interface ProductionPackage18 {
  title: string;
  primaryGoal: GoalType;
  targetAudienceAndPitch: string;
  selectedHook: string;
  hookLab: HookLabResult;
  fullVoiceoverScript: string;
  scenes: SceneKeyframePlan[];
  totalDurationSec: number;
  voiceAndSfxDirection: string;
  finalRevealAndSaveRule: {
    revealBeat: string;
    ruleLine1: string;
    ruleLine2: string;
  };
  thumbnailConcept: {
    headline: string;
    visualComposition: string;
  };
  captionAndHashtags: {
    caption: string;
    hashtags: string[];
  };
  debateQuestion5050: string;
  expectedSaveShareReason: string;
  primaryKpiToWatch: 'Skip Rate (3s)' | 'Avg Watch Time' | 'Shares per Reach' | 'Saves per Reach';
  antiDropCompliant: boolean;
  pacingMode?: PacingMode;
  endingMode?: EndingMode;
  directorEngineUsed?: 'gemini-pro' | 'offline-smart-parser' | 'blueprint';
  matchCut?: MatchCutSpec | null;
  en?: EnglishProductionPack;
  playerOverlay?: PlayerOverlaySpec;
  seriesTagAr?: string;
  seriesTagEn?: string;
  vaultCategory?: VaultCategoryId;
  vaultEpisodeNumber?: number;
  isProVault?: boolean;
  generatedAt: number;
  updatedAt: number;
}

export interface IdeaRecord {
  id: string;
  serialNumber: number;
  title: string;
  pitchFormat: PitchFormat;
  pillar: PillarId;
  cognitiveFormat: CognitiveFormat;
  goal: GoalType;
  viralAngle?: ViralAngleId;
  vaultCategory?: VaultCategoryId;
  vaultEpisodeNumber?: number;
  seriesTagAr?: string;
  seriesTagEn?: string;
  isProVault?: boolean;
  situation: string;
  problemSummary: string;
  tacticalSolution: string;
  hookPreview: string;
  hookPattern: HookPattern;
  defaultMoves: TacticalMoveId[];
  demand: DemandDiscovery;
  fingerprint: IdeaFingerprint;
  duplicateCheck: DuplicateCheckResult;
  scoring: ScoreBreakdown;
  status: IdeaStatus;
  favorite: boolean;
  notes: string;
  production: ProductionPackage18 | null;
  en?: EnglishIdeaSummary;
  createdAt: number;
  updatedAt: number;
}

export interface PerformanceLog {
  id: string;
  ideaId: string | null;
  title: string;
  pitchFormat: PitchFormat;
  pillar: PillarId;
  hookPattern: HookPattern;
  cognitiveFormat: CognitiveFormat;
  durationSec: number;
  views: number;
  reach: number;
  avgWatchTimeSec: number;
  skipRatePct: number | null;
  retentionCurveNote: string;
  recurringComment?: string;
  shares: number;
  saves: number;
  comments: number;
  likes: number;
  newFollows: number;
  publishedAt: string;
  createdAt: number;
}

export interface ScoringWeights {
  audienceRelevance: number;
  angleOriginality: number;
  hookStoppingPower: number;
  tacticalValue: number;
  retentionArchitecture: number;
  shareSavePotential: number;
  followerConversion: number;
  visual3dFeasibility: number;
}

export interface AccountBenchmarks {
  totalLogs: number;
  avgViews: number;
  avgReach: number;
  avgWatchTimeSec: number;
  avgWatchRatioPct: number;
  avgSkipRatePct: number | null;
  avgShareRatePct: number;
  avgSaveRatePct: number;
  avgFollowRatePct: number;
  bestPillars: Array<{ pillar: PillarId; avgPerformanceIndex: number; count: number }>;
  bestHookPatterns: Array<{ pattern: HookPattern; avgPerformanceIndex: number; count: number }>;
  bestCognitiveFormats: Array<{ format: CognitiveFormat; avgShareSaveRate: number; count: number }>;
  optimalDurationRange: { minSec: number; maxSec: number; avgIndex: number } | null;
  saturatedTopics: Array<{ pillar: PillarId; count: number; avgIndex: number; reason: string }>;
  recommendedWeights: ScoringWeights;
  winningPrincipleSummary: string;
}

export type AIProviderType = 'offline' | 'gemini' | 'openai' | 'anthropic';

export interface ProviderConnectionStatus {
  provider: AIProviderType;
  state: 'offline-ready' | 'untested' | 'testing' | 'connected-server' | 'connected-byok' | 'error';
  message: string;
  lastCheckedAt: number | null;
  ttsReady: boolean;
}

export interface FactorySettings {
  id: 'singleton';
  pillarDistribution: Record<PillarId, number>;
  audienceProfile: string;
  arabicDialect: string;
  toneStyle: string;
  pitchVisualStyle: 'tactical-turf' | 'obsidian';
  tokenGeometry: 'cylinder' | 'hex-prism';
  provider: AIProviderType;
  preferredTtsVoice: GeminiTtsVoiceId;
  scoringWeights: ScoringWeights;
  tacticalSfxEnabled?: boolean;
  activeBrandPackId?: string;
  pacingMode?: PacingMode;
  endingMode?: EndingMode;
  updatedAt: number;
}

export interface BatchCheckpoint {
  id: 'active-batch';
  targetTotal: number;
  generatedCount: number;
  batchSize: 5 | 10 | 20 | 50;
  cursorIndex: number;
  paused: boolean;
  lastUpdatedAt: number;
}

export interface FactoryBackupBundle {
  schemaVersion: 1 | 2 | 3;
  exportedAt: string;
  app: 'MAYDAN_FOOTBALL_REEL_ENGINE';
  ideas: IdeaRecord[];
  performance: PerformanceLog[];
  settings: FactorySettings;
  checkpoint: BatchCheckpoint | null;
  playerAssets?: PlayerAssetRecord[];
  brandPacks?: BrandPack[];
}

export const PILLAR_LABELS: Record<PillarId, string> = {
  formations: 'الخطط والتشكيلات وتحوّلاتها',
  off_ball: 'التحركات بدون كرة واستغلال المساحات',
  decision_making: 'قراءة اللعب واتخاذ القرار تحت الضغط',
  pressing_transitions: 'الضغط والدفاع والتحولات والمرتدات',
  roles_triangles: 'المراكز والأدوار والثنائيات والمثلثات',
  errors_set_pieces: 'الأخطاء الشائعة + الكرات الثابتة',
  match_crises: 'مواقف وأزمات المباريات والمقارنات',
};

export const VIRAL_ANGLE_META: Record<
  ViralAngleId,
  { labelAr: string; labelEn: string; descAr: string }
> = {
  hidden_trap: {
    labelAr: 'الفخ الخفي (غلط 90% من اللاعبين)',
    labelEn: 'The Hidden Trap',
    descAr: 'كشف خطأ لا يلاحظه المشاهد بالعين العادية في أول ثانيتين',
  },
  defender_error: {
    labelAr: 'لماذا أخطأ المدافع رغم صحة موقعه؟',
    labelEn: 'Why the Defender Lost',
    descAr: 'تفكيك زاوية الجسد أو ظل التغطية الذي ضرب الدفاع رغم وجوده',
  },
  tight_space_3s: {
    labelAr: 'حيلة 3 ثوانٍ في المساحة الضيقة',
    labelEn: '3-Second Micro-Hack',
    descAr: 'حل عملي سريع يحفظه اللاعب ليطبقه في حجز الخماسي أو السباعي',
  },
  last_min_5050: {
    labelAr: 'قرار الدقيقة الأخيرة 50/50',
    labelEn: 'Last-Minute 50/50',
    descAr: 'مفترق طرق يرفع الجدل والتعليقات بين قرارين متقاربين',
  },
};

export const DEFAULT_PILLAR_DISTRIBUTION: Record<PillarId, number> = {
  formations: 15,
  off_ball: 20,
  decision_making: 15,
  pressing_transitions: 15,
  roles_triangles: 15,
  errors_set_pieces: 10,
  match_crises: 10,
};

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  audienceRelevance: 15,
  angleOriginality: 10,
  hookStoppingPower: 15,
  tacticalValue: 15,
  retentionArchitecture: 15,
  shareSavePotential: 15,
  followerConversion: 5,
  visual3dFeasibility: 10,
};

export const ALL_IDEA_STATUSES: IdeaStatus[] = [
  'فكرة جديدة',
  'قيد التقييم',
  'مقبول',
  'يحتاج تعديلاً',
  'يحتاج مراجعة تكتيكية',
  'جاهز للإنتاج',
  'تم إنتاجه',
  'تم نشره',
  'تم تحليل أدائه',
  'مرفوض',
];

export const DEFAULT_FACTORY_SETTINGS: FactorySettings = {
  id: 'singleton',
  pillarDistribution: { ...DEFAULT_PILLAR_DISTRIBUTION },
  audienceProfile: 'مشجعون، لاعبو حجوزات وهواة، مهتمون بالتكتيك (عربي عام)',
  arabicDialect: 'عربية كروية بيضاء سريعة الإيقاع',
  toneStyle: 'تحليل عملي حاد وواضح بلا مصطلحات أكاديمية معقدة',
  pitchVisualStyle: 'obsidian',
  tokenGeometry: 'cylinder',
  provider: 'gemini',
  preferredTtsVoice: 'Orus',
  scoringWeights: { ...DEFAULT_SCORING_WEIGHTS },
  tacticalSfxEnabled: true,
  activeBrandPackId: 'maydan-obsidian-gold',
  pacingMode: 'fast_shock',
  endingMode: 'save_share',
  updatedAt: Date.now(),
};
