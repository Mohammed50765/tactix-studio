import { z } from 'zod';

export const NormalizedCoordSchema = z.number().min(0).max(1);
export const RatioSchema = z.number().min(0).max(1);

export const Point2DSchema = z.object({
  x: NormalizedCoordSchema,
  y: NormalizedCoordSchema,
});
export type Point2D = z.infer<typeof Point2DSchema>;

export const FormatSchema = z.enum(['6v6', '7v7', '5v5', '11v11', 'freeze_frame']);
export type PitchFormat = z.infer<typeof FormatSchema>;

export const ThemeIdSchema = z.enum([
  'maydan-gold',
  'tactix-classic',
  'volt',
  'obsidian_gold',
  'euro_cyan',
  'red_alert',
]);
export type ThemeId = z.infer<typeof ThemeIdSchema>;
export type DualThemeMode = 'maydan-gold' | 'tactix-classic';

export const SceneKindSchema = z.enum([
  'intro_3d',
  'tactical',
  'standard',
  'split_screen',
  'wrong_vs_right',
  'pause_guess',
  'vs_compare',
  'freeze_frame',
  'checklist',
  'outro',
]);
export type SceneKind = z.infer<typeof SceneKindSchema>;

export const PlayerTokenSchema = z.object({
  id: z.string().min(1),
  number: z.union([z.number().int().min(1).max(99), z.string().min(1).max(4)]),
  team: z.enum(['home', 'away']),
  x: NormalizedCoordSchema,
  y: NormalizedCoordSchema,
  role: z.string().max(24).optional(),
  highlight: z.boolean().optional(),
  facingDeg: z.number().optional(),
});
export type PlayerToken = z.infer<typeof PlayerTokenSchema>;

const BaseEventFields = {
  id: z.string().min(1),
  startRatio: RatioSchema,
  endRatio: RatioSchema,
};

export const PassEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('pass'),
  from: Point2DSchema,
  to: Point2DSchema,
  curveOffset: z.number().min(-0.6).max(0.6).default(0.12),
});

export const ShotEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('shot'),
  from: Point2DSchema,
  to: Point2DSchema,
  curveOffset: z.number().min(-0.6).max(0.6).default(0.18),
  targetCorner: z.enum(['top_left', 'top_right']).optional(),
});

export const RunEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('run'),
  from: Point2DSchema,
  to: Point2DSchema,
  playerId: z.string().optional(),
  feintAt: RatioSchema.optional(),
  feintTarget: Point2DSchema.optional(),
});

export const VisionConeEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('vision_cone'),
  origin: Point2DSchema,
  angleDeg: z.number().min(-360).max(360),
  spreadDeg: z.number().min(10).max(160).default(56),
  length: z.number().min(0.08).max(0.95).default(0.38),
});

export const CalloutEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('callout'),
  x: NormalizedCoordSchema,
  y: NormalizedCoordSchema,
  text: z.string().min(1).max(64),
  emoji: z.string().max(8).optional(),
  tone: z.enum(['accent', 'danger', 'neutral']).optional(),
});

export const PulseEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('pulse'),
  x: NormalizedCoordSchema,
  y: NormalizedCoordSchema,
  playerId: z.string().optional(),
});

export const FormationBandsEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('formation_bands'),
  bands: z.array(z.number().int().min(1).max(6)).min(2).max(4),
  labels: z.array(z.string().max(24)).optional(),
});

export const SpotlightEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('spotlight'),
  fx: NormalizedCoordSchema,
  fy: NormalizedCoordSchema,
  zoom: z.number().min(1.1).max(1.6).default(1.38),
});

export const CountdownEventSchema = z.object({
  ...BaseEventFields,
  type: z.literal('countdown'),
  seconds: z.number().int().min(2).max(5).default(3),
  question: z.string().min(1).max(96),
  answerLabel: z.string().max(64).optional(),
});

export const TacticalEventSchema = z
  .discriminatedUnion('type', [
    PassEventSchema,
    ShotEventSchema,
    RunEventSchema,
    VisionConeEventSchema,
    CalloutEventSchema,
    PulseEventSchema,
    FormationBandsEventSchema,
    SpotlightEventSchema,
    CountdownEventSchema,
  ])
  .refine((ev) => ev.endRatio >= ev.startRatio, {
    message: 'endRatio must be greater than or equal to startRatio',
    path: ['endRatio'],
  });
export type TacticalEvent = z.infer<typeof TacticalEventSchema>;

export const WrongRightConfigSchema = z.object({
  wrongEvents: z.array(TacticalEventSchema),
  rightEvents: z.array(TacticalEventSchema),
  wrongLabel: z.string().min(1).max(48).default('غلط ❌'),
  rightLabel: z.string().min(1).max(48).default('صح ✅'),
});
export type WrongRightConfig = z.infer<typeof WrongRightConfigSchema>;

export const VsConfigSchema = z.object({
  topLabel: z.string().min(1).max(48),
  bottomLabel: z.string().min(1).max(48),
  votePercentTop: z.number().min(5).max(95).default(50),
});
export type VsConfig = z.infer<typeof VsConfigSchema>;

export const ChecklistItemSchema = z.object({
  text: z.string().min(1).max(120),
  accentWord: z.string().max(40).default(''),
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const AudioMetaSchema = z.object({
  audioBlobId: z.string().min(1),
  durationMs: z.number().positive(),
  source: z.enum(['tts', 'mic', 'import']),
  textHash: z.string(),
});
export type AudioMeta = z.infer<typeof AudioMetaSchema>;

// ============================================================================
// MAGNETIC VISUAL & CINEMATIC VFX SCHEMAS (100% OPTIONAL & BACKWARD COMPATIBLE)
// ============================================================================

export const SplitScreenConfigSchema = z.object({
  enabled: z.boolean().default(true).optional(),
  topLabel: z.string().min(1).max(48).default('اللاعب العادي ❌'),
  bottomLabel: z.string().min(1).max(48).default('اللاعب الذكي ✅'),
  topPlayers: z.array(PlayerTokenSchema).default([]),
  topEvents: z.array(TacticalEventSchema).default([]),
  bottomPlayers: z.array(PlayerTokenSchema).default([]),
  bottomEvents: z.array(TacticalEventSchema).default([]),
});
export type SplitScreenConfig = z.infer<typeof SplitScreenConfigSchema>;

export const OpenSpaceZoneSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(48).default('مساحة مفتوحة!'),
  points: z.array(Point2DSchema).min(3).max(8),
  targetMorphPoints: z.array(Point2DSchema).min(3).max(8).optional(),
  color: z.enum(['accent', 'emerald', 'amber', 'danger']).default('accent').optional(),
  startRatio: RatioSchema.default(0.1),
  endRatio: RatioSchema.default(0.95),
});
export type OpenSpaceZone = z.infer<typeof OpenSpaceZoneSchema>;
export type OpenSpaceZoneConfig = OpenSpaceZone;

export const FogOfWarConfigSchema = z.object({
  enabled: z.boolean().default(false),
  defenderIds: z.array(z.string()).default([]),
  coneSpreadDeg: z.number().min(15).max(160).default(68),
  coneLengthNorm: z.number().min(0.1).max(0.95).default(0.34),
  darknessOpacity: z.number().min(0.2).max(0.92).default(0.72),
  blindspotTargetPlayerId: z.string().optional(),
  blindspotLabel: z.string().max(48).default('نقطة عمياء 👁️'),
});
export type FogOfWarConfig = z.infer<typeof FogOfWarConfigSchema>;

export const LaserLaneSchema = z.object({
  id: z.string().min(1),
  fromDefenderId: z.string().min(1),
  toDefenderId: z.string().min(1),
  breakAtSec: z.number().min(0).max(60).default(1.6),
  corridorTarget: Point2DSchema.optional(),
  corridorWidthNorm: z.number().min(0.04).max(0.4).default(0.13).optional(),
  label: z.string().max(48).default('ممر تمرير مفتوح ⚡').optional(),
});
export type LaserLane = z.infer<typeof LaserLaneSchema>;
export type LaserLaneConfig = LaserLane;

export const GhostTrailSchema = z.object({
  id: z.string().min(1),
  playerId: z.string().min(1),
  feintAtRatio: RatioSchema.default(0.25),
  endRatio: RatioSchema.default(0.78),
  fakeDirection: Point2DSchema,
  burstDirection: Point2DSchema,
});
export type GhostTrail = z.infer<typeof GhostTrailSchema>;
export type GhostTrailConfig = GhostTrail;

export const ScanRadarSchema = z.object({
  id: z.string().min(1),
  playerId: z.string().min(1),
  triggerRatio: RatioSchema.default(0.18),
  durationSec: z.number().min(0.25).max(2.5).default(0.6),
  tags: z.array(z.string().max(48)).default([]),
});
export type ScanRadar = z.infer<typeof ScanRadarSchema>;
export type ScanRadarConfig = ScanRadar;

export const ElasticTetherSchema = z.object({
  id: z.string().min(1),
  fromPlayerId: z.string().min(1),
  toPlayerId: z.string().min(1),
  startRatio: RatioSchema.default(0),
  endRatio: RatioSchema.default(1),
  label: z.string().max(48).optional(),
});
export type ElasticTether = z.infer<typeof ElasticTetherSchema>;
export type ElasticTetherConfig = ElasticTether;

export const CameraRigConfigSchema = z.object({
  mode: z.enum(['standard', 'pov-drop', 'ball-tracking', 'smart-auto']).default('standard'),
  povTargetPlayerId: z.string().optional(),
  povStartRatio: RatioSchema.default(0.14).optional(),
  povEndRatio: RatioSchema.default(0.78).optional(),
  zoomLevel: z.number().min(1.0).max(1.6).default(1.28).optional(),
  slowMoStartRatio: RatioSchema.default(0.32).optional(),
  slowMoEndRatio: RatioSchema.default(0.56).optional(),
  slowMoFactor: z.number().min(0.15).max(1.0).default(0.25).optional(),
  enableImpactShake: z.boolean().default(true).optional(),
});
export type CameraRigConfig = z.infer<typeof CameraRigConfigSchema>;

export const ThreatMeterKeyframeSchema = z.object({
  atRatio: RatioSchema,
  percent: z.number().min(0).max(100),
  label: z.string().max(48).optional(),
});
export type ThreatMeterKeyframe = z.infer<typeof ThreatMeterKeyframeSchema>;

export const ThreatMeterConfigSchema = z.object({
  enabled: z.boolean().default(false),
  label: z.string().max(48).optional(),
  keyframes: z
    .array(ThreatMeterKeyframeSchema)
    .min(1)
    .default([
      { atRatio: 0, percent: 18 },
      { atRatio: 0.55, percent: 46 },
      { atRatio: 0.85, percent: 88, label: 'خطر حاسم ⚡' },
    ]),
});
export type ThreatMeterConfig = z.infer<typeof ThreatMeterConfigSchema>;

export const PitchScaleMorphConfigSchema = z.object({
  enabled: z.boolean().default(false),
  fromFormat: FormatSchema.default('11v11'),
  toFormat: FormatSchema.default('6v6'),
  startRatio: RatioSchema.default(0.15),
  endRatio: RatioSchema.default(0.82),
});
export type PitchScaleMorphConfig = z.infer<typeof PitchScaleMorphConfigSchema>;

export const DebateTrapConfigSchema = z.object({
  enabled: z.boolean().default(false),
  triggerAtSec: z.number().min(0.2).max(30).default(1.2),
  pauseDurationSec: z.number().min(0.8).max(5).default(2.5),
  question: z.string().max(120).default('مين الغلطان باللقطة؟ 🤔'),
  optionA: z.string().max(64).default('خيار A: تمريرة العمق'),
  optionB: z.string().max(64).default('خيار B: تسديدة مباشرة'),
  leaveOpenForComments: z.boolean().default(true),
});
export type DebateTrapConfig = z.infer<typeof DebateTrapConfigSchema>;

export const SceneVfxConfigSchema = z.object({
  openSpaceZones: z.array(OpenSpaceZoneSchema).optional(),
  fogOfWar: FogOfWarConfigSchema.optional(),
  laserLanes: z.array(LaserLaneSchema).optional(),
  ghostTrails: z.array(GhostTrailSchema).optional(),
  scanRadars: z.array(ScanRadarSchema).optional(),
  elasticTethers: z.array(ElasticTetherSchema).optional(),
  cameraRig: CameraRigConfigSchema.optional(),
  threatMeter: ThreatMeterConfigSchema.optional(),
  pitchScaleMorph: PitchScaleMorphConfigSchema.optional(),
  debateTrap: DebateTrapConfigSchema.optional(),
  openingWhistle: z.boolean().optional(),
});
export type SceneVfxConfig = z.infer<typeof SceneVfxConfigSchema>;

export const ReelSceneSchema = z.object({
  id: z.string().min(1),
  badge: z.string().max(16).default(''),
  title: z.string().min(1).max(120),
  subtitle: z.string().max(180).default(''),
  narrationText: z.string().min(1).max(1200),
  kind: SceneKindSchema,
  beatRole: z.enum(['hook', 'mistake', 'fix', 'cta']).optional(),
  mode: z.enum(['standard', 'split-screen']).optional(),
  enableKineticCaptions: z.boolean().optional(),
  durationMs: z.number().int().min(1500).max(60000),
  paddingMs: z.number().int().min(0).max(2000).default(120),
  freezeImageBlobId: z.string().optional(),
  freezeDim: z.number().min(0).max(0.85).optional(),
  freezeKenBurns: z.boolean().optional(),
  players: z.array(PlayerTokenSchema),
  events: z.array(TacticalEventSchema),
  wrongRightConfig: WrongRightConfigSchema.optional(),
  vsConfig: VsConfigSchema.optional(),
  splitScreenConfig: SplitScreenConfigSchema.optional(),
  checklistItems: z.array(ChecklistItemSchema).optional(),
  audioMeta: AudioMetaSchema.optional(),
  vfx: SceneVfxConfigSchema.optional(),
});
export type ReelScene = z.infer<typeof ReelSceneSchema>;

export const BrandConfigSchema = z.object({
  brandNameAr: z.string().min(1).max(40),
  brandNameEn: z.string().min(1).max(40),
  igHandle: z.string().min(1).max(40),
  promoCtaText: z.string().max(120),
  showPromoOutro: z.boolean().default(true),
  seriesTag: z.string().max(60).optional(),
  showTopProgressBar: z.boolean().optional(),
  shareBaitText: z.string().max(160).optional(),
  shareBaitPrompt: z.string().max(160).optional(),
  showMaydanPlug: z.boolean().optional(),
  maydanPlugText: z.string().max(160).optional(),
});
export type BrandConfig = z.infer<typeof BrandConfigSchema>;

export const MusicConfigSchema = z.object({
  audioBlobId: z.string().min(1),
  volumeDb: z.number().min(-40).max(0).default(-14),
  startOffsetSec: z.number().min(0).max(600).default(0),
  autoDuckDb: z.number().min(-30).max(-4).default(-16),
});
export type MusicConfig = z.infer<typeof MusicConfigSchema>;

export const LoopBridgeSchema = z.object({
  openingLine: z.string().max(280),
  closingLine: z.string().max(280),
});
export type LoopBridge = z.infer<typeof LoopBridgeSchema>;

export const HiddenDetailHookSchema = z.object({
  enabled: z.boolean().default(false),
  targetPlayerNumber: z.number().int().min(1).max(99).default(7),
  targetTimeSec: z.number().min(1).max(30).default(4),
  promptText: z
    .string()
    .max(140)
    .default('انتبهت شو ساوى رقم 7 بالثانية 4؟ ارجع شوفه 👀'),
});
export type HiddenDetailHook = z.infer<typeof HiddenDetailHookSchema>;

export const StoryTeaserSchema = z.object({
  storyHookTitle: z.string().max(120),
  pollQuestion: z.string().max(160),
  pollOption1: z.string().max(60),
  pollOption2: z.string().max(60),
  viralCommentCTA: z.string().max(180),
});
export type StoryTeaser = z.infer<typeof StoryTeaserSchema>;

export const LaunchPackSchema = z.object({
  ideaId: z.string().optional(),
  coverTitles: z.object({
    shock: z.string().max(160),
    curiosity: z.string().max(160),
    challenge: z.string().max(160),
  }),
  storyTeaser: StoryTeaserSchema.optional(),
  seoCaption: z.string().max(2200),
  pinnedComment: z.string().max(500),
  altText: z.string().max(600),
  instagramTopics: z.array(z.string().max(80)).min(1).max(6),
  seoFilename: z.string().max(140),
});
export type LaunchPack = z.infer<typeof LaunchPackSchema>;

export const ReelProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  updatedAt: z.number().int().positive().default(() => Date.now()),
  format: FormatSchema,
  themeId: ThemeIdSchema,
  loopSeamless: z.boolean().default(false),
  enableKineticCaptions: z.boolean().default(true).optional(),
  kineticCaptionsEnabled: z.boolean().default(true).optional(),
  loopBridge: LoopBridgeSchema.optional(),
  hiddenDetailHook: HiddenDetailHookSchema.optional(),
  launchPack: LaunchPackSchema.optional(),
  hookTitleVariantA: z.string().max(140).optional(),
  hookTitleVariantB: z.string().max(140).optional(),
  brand: BrandConfigSchema,
  music: MusicConfigSchema.optional(),
  scenes: z.array(ReelSceneSchema).min(1).max(30),
});
export type ReelProject = z.infer<typeof ReelProjectSchema>;

export function validateProject(input: unknown): {
  success: true;
  data: ReelProject;
} | {
  success: false;
  errors: string[];
} {
  const result = ReelProjectSchema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data };
  }
  const errors = result.error.issues.map((issue) => {
    const pathStr = issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${pathStr}: ${issue.message}`;
  });
  return { success: false, errors };
}

export function getTotalDurationMs(project: ReelProject): number {
  return project.scenes.reduce((sum, s) => sum + s.durationMs, 0);
}
