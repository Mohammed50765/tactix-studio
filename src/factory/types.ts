export type PitchFormat = '5v5' | '6v6' | '7v7' | '11v11';
export type ReelLanguage = 'ar' | 'en';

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
  label: string; // Always explicit: "مؤشر جودة داخلي قابل للمعايرة"
  criteria: ScoreCriterion[];
  tacticalGate: TacticalGateResult;
  calibratedFromAccountData: boolean;
}

export interface DuplicateCheckResult {
  status: DuplicateStatus;
  similarityScore: number; // 0..1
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
    speedUnder3s: number; // /20
    problemClarity: number; // /20
    curiosityPull: number; // /15
    promiseClarity: number; // /15
    contentFit: number; // /15
    promiseHonesty: number; // /15
  };
  totalScore: number; // /100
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

export interface SceneTokenOverride {
  id: string;
  x: number;
  y: number;
  label?: string;
}

export interface SceneKeyframePlan {
  id: string;
  index: number;
  phaseLabel: string; // e.g., "الهوك الفوري", "كشف الخطأ", "الحل التكتيكي", "التصعيد البصري", "القاعدة والنقاش"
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
  onScreenText: string; // Strictly inside Reels safe zone
  onScreenTone: 'gold' | 'red' | 'emerald' | 'white';
  visualDirection: string;
  ballAndSpaceNotes: string;
  cameraNote: string;
  transitionNote: string;
  moveId: TacticalMoveId;
  visualShiftTrigger: string; // Explicit 3-5s anti-boredom shift
  sfxCue: 'pass' | 'whistle' | 'whoosh' | 'impact' | 'none';
  tokenOverrides?: SceneTokenOverride[];
  customArrow?: { fromX: number; fromY: number; toX: number; toY: number; color: 'gold' | 'emerald' | 'red' } | null;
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

export type PlayerReelMode = 'play_like' | 'style_vs_style' | 'small_sided';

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
  comparePlayerId?: string;
  comparePlayerNameAr?: string;
  comparePlayerNameEn?: string;
  compareJerseyNumber?: number;
  compareSubtitleAr?: string;
  compareSubtitleEn?: string;
}

export interface ProductionPackage18 {
  // 1. Title
  title: string;
  // 2. Primary Goal
  primaryGoal: GoalType;
  // 3. Target Audience & Pitch
  targetAudienceAndPitch: string;
  // 4. Selected Hook + Hook Lab
  selectedHook: string;
  hookLab: HookLabResult;
  // 5. Full Voiceover Script
  fullVoiceoverScript: string;
  // 6-11. Synchronized Scenes (timing, visual direction, ball/space coords, camera, transitions, safe-zone on-screen text)
  scenes: SceneKeyframePlan[];
  totalDurationSec: number;
  // 12. Voice Tone & Light Tactical SFX (no music)
  voiceAndSfxDirection: string;
  // 13. Final Reveal + Saveable Rule Card
  finalRevealAndSaveRule: {
    revealBeat: string;
    ruleLine1: string;
    ruleLine2: string;
  };
  // 14. Thumbnail Design & Short Headline
  thumbnailConcept: {
    headline: string;
    visualComposition: string;
  };
  // 15. Ready Caption & Hashtags
  captionAndHashtags: {
    caption: string;
    hashtags: string[];
  };
  // 16. Engagement CTA & 50/50 Debate Question
  debateQuestion5050: string;
  // 17. Expected Save/Share Reason
  expectedSaveShareReason: string;
  // 18. Primary Post-Publish KPI
  primaryKpiToWatch: 'Skip Rate (3s)' | 'Avg Watch Time' | 'Shares per Reach' | 'Saves per Reach';
  antiDropCompliant: boolean;
  /** Parallel English Dual-Channel production track sharing the exact same 3D choreography */
  en?: EnglishProductionPack;
  /** Optional Star Blueprint cinematic card & badge overlay metadata */
  playerOverlay?: PlayerOverlaySpec;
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
  /** Parallel English summary for Dual-Channel AR/EN workflow */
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
  skipRatePct: number | null; // Optional
  retentionCurveNote: string;
  shares: number;
  saves: number;
  comments: number;
  likes: number;
  newFollows: number;
  publishedAt: string; // YYYY-MM-DD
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
  pillarDistribution: Record<PillarId, number>; // sums to 100
  audienceProfile: string;
  arabicDialect: string;
  toneStyle: string;
  pitchVisualStyle: 'tactical-turf' | 'obsidian';
  tokenGeometry: 'cylinder' | 'hex-prism';
  provider: AIProviderType;
  preferredTtsVoice: 'Orus' | 'Fenrir' | 'Charon' | 'Puck';
  scoringWeights: ScoringWeights;
  tacticalSfxEnabled?: boolean;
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
  schemaVersion: 1 | 2;
  exportedAt: string;
  app: 'MAYDAN_FOOTBALL_REEL_ENGINE';
  ideas: IdeaRecord[];
  performance: PerformanceLog[];
  settings: FactorySettings;
  checkpoint: BatchCheckpoint | null;
  playerAssets?: PlayerAssetRecord[];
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
  arabicDialect: 'عربية بيضاء مبسطة وسريعة الإيقاع',
  toneStyle: 'تحليل عملي حاد وواضح بلا مصطلحات أكاديمية معقدة',
  pitchVisualStyle: 'tactical-turf',
  tokenGeometry: 'cylinder',
  provider: 'offline',
  preferredTtsVoice: 'Orus',
  scoringWeights: { ...DEFAULT_SCORING_WEIGHTS },
  tacticalSfxEnabled: true,
  updatedAt: Date.now(),
};
