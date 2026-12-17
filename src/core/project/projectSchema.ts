import { z } from 'zod';
import type { TacticalSceneGraph } from '../../humanMotionEngine/director/sceneGraph';

export const MAYDAN_PROJECT_SCHEMA_VERSION = 1 as const;

export const MaydanLanguageSchema = z.enum(['ar', 'en']);
export const MaydanMatchFormatSchema = z.enum(['5v5', '6v6', '7v7', '8v8', '11v11', 'custom']);
export const MaydanProjectStatusSchema = z.enum([
  'draft',
  'planning',
  'simulating',
  'review',
  'ready-to-export',
  'exported',
  'archived',
]);

const NonEmptyIdSchema = z.string().trim().min(1).max(160);
const SafeTimestampSchema = z.number().finite().int().nonnegative();

export const MaydanProjectTeamSchema = z.object({
  id: NonEmptyIdSchema,
  name: z.string().trim().min(1).max(80),
  side: z.enum(['home', 'away']),
  formation: z.string().trim().max(32).optional(),
});

export const MaydanTacticalBriefSchema = z.object({
  sourceText: z.string().max(8000).default(''),
  objective: z.string().max(1000).default(''),
  context: z.enum(['training', 'match', 'analysis', 'content']).default('content'),
  constraints: z.array(z.string().max(500)).max(40).default([]),
});

export const MaydanTacticalPlanSchema = z.object({
  conceptId: NonEmptyIdSchema,
  confidence: z.enum(['high', 'moderate', 'low', 'unresolved']),
  homeFormation: z.string().trim().max(32).default(''),
  awayFormation: z.string().trim().max(32).default(''),
  principles: z.array(z.string().max(500)).max(80).default([]),
  uncertainties: z.array(z.string().max(500)).max(80).default([]),
  unsupportedActions: z.array(z.string().max(240)).max(80).default([]),
});

export const MaydanAssetReferenceSchema = z.object({
  id: NonEmptyIdSchema,
  kind: z.enum(['character', 'motion', 'audio', 'image', 'video', 'other']),
  source: z.enum(['local', 'bundled', 'user-import', 'external-reference']),
  name: z.string().max(180).default(''),
  mimeType: z.string().max(120).optional(),
  localPath: z.string().max(1000).optional(),
  contentHash: z.string().max(160).optional(),
});

export const MaydanSourceReferenceSchema = z.object({
  system: z.enum([
    'reel-project',
    'hq-video-project',
    'factory-idea',
    'director-project',
    'holosim-project',
    'tactics-project',
  ]),
  id: NonEmptyIdSchema,
});

export const MaydanLegacySnapshotSchema = z.object({
  system: z.enum([
    'reel-project',
    'hq-video-project',
    'factory-idea',
    'director-project',
    'holosim-project',
    'tactics-project',
  ]),
  id: NonEmptyIdSchema,
  capturedAt: SafeTimestampSchema,
  payload: z.record(z.string(), z.unknown()),
});

export const MaydanExportSettingsSchema = z.object({
  aspect: z.enum(['9:16', '16:9']).default('9:16'),
  fps: z.union([z.literal(30), z.literal(60)]).default(30),
  durationSec: z.number().finite().positive().max(3600).default(30),
  width: z.number().int().min(240).max(7680).default(1080),
  height: z.number().int().min(240).max(7680).default(1920),
  includeVoiceover: z.boolean().default(false),
});

export const MaydanQualityIssueSchema = z.object({
  id: NonEmptyIdSchema,
  severity: z.enum(['info', 'warning', 'critical']),
  category: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(1000),
  repairable: z.boolean().default(false),
});

export const MaydanQualityReportSchema = z.object({
  checkedAt: SafeTimestampSchema,
  passed: z.boolean(),
  issues: z.array(MaydanQualityIssueSchema).max(500).default([]),
});

export const MaydanProjectRevisionSchema = z.object({
  revision: z.number().int().positive(),
  savedAt: SafeTimestampSchema,
  summary: z.string().trim().min(1).max(500),
});

export const MaydanSimulationSettingsSchema = z.object({
  fixedStepHz: z.literal(60).default(60),
  seed: z.number().int().min(0).max(4_294_967_295).default(1),
  deterministic: z.boolean().default(true),
  performancePreset: z.enum(['high', 'balanced', 'android-mobile']).default('balanced'),
});

export const MaydanUserEditSchema = z.object({
  id: NonEmptyIdSchema,
  editedAt: SafeTimestampSchema,
  target: z.enum(['project', 'tactics', 'player', 'ball', 'action', 'camera', 'overlay', 'audio']),
  operation: z.enum(['create', 'update', 'delete', 'reorder']),
  summary: z.string().trim().min(1).max(500),
  beforeHash: z.string().max(160).optional(),
  afterHash: z.string().max(160).optional(),
});

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasString(value: UnknownRecord, key: string): boolean {
  return typeof value[key] === 'string';
}

function hasFiniteNumber(value: UnknownRecord, key: string): boolean {
  return typeof value[key] === 'number' && Number.isFinite(value[key]);
}

function isScenePlayer(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    hasString(value, 'id') &&
    hasString(value, 'label') &&
    hasString(value, 'team') &&
    hasString(value, 'role') &&
    hasFiniteNumber(value, 'jerseyNumber') &&
    hasFiniteNumber(value, 'startX') &&
    hasFiniteNumber(value, 'startZ') &&
    hasFiniteNumber(value, 'startHeadingDeg') &&
    (value.startsWithBall === undefined || typeof value.startsWithBall === 'boolean')
  );
}

function isSceneBeat(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    hasString(value, 'id') &&
    hasFiniteNumber(value, 'order') &&
    hasFiniteNumber(value, 'startSec') &&
    hasFiniteNumber(value, 'endSec') &&
    hasString(value, 'titleAr') &&
    hasString(value, 'titleEn') &&
    hasString(value, 'narrationAr') &&
    hasString(value, 'narrationEn') &&
    hasString(value, 'captionAr') &&
    hasString(value, 'captionEn') &&
    hasString(value, 'explanationAr') &&
    hasString(value, 'explanationEn') &&
    hasString(value, 'tone')
  );
}

function isSceneAction(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    hasString(value, 'id') &&
    hasString(value, 'beatId') &&
    hasString(value, 'actorId') &&
    hasString(value, 'type') &&
    hasFiniteNumber(value, 'timeSec') &&
    (value.executionSource === 'mocap-clip' || value.executionSource === 'procedural-approx') &&
    hasString(value, 'clipOrMethodLabel')
  );
}

function isSceneCamera(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    hasString(value, 'id') &&
    hasFiniteNumber(value, 'timeSec') &&
    hasString(value, 'preset') &&
    hasFiniteNumber(value, 'durationSec') &&
    (value.transition === 'cut' || value.transition === 'smooth')
  );
}

function isSceneOverlay(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    hasString(value, 'id') &&
    hasFiniteNumber(value, 'startSec') &&
    hasFiniteNumber(value, 'endSec') &&
    hasString(value, 'kind') &&
    hasString(value, 'textAr') &&
    hasString(value, 'textEn') &&
    hasString(value, 'position') &&
    hasString(value, 'tone') &&
    typeof value.rtl === 'boolean'
  );
}

function isSceneAudioCue(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    hasString(value, 'id') &&
    hasFiniteNumber(value, 'timeSec') &&
    hasString(value, 'kind') &&
    hasString(value, 'label') &&
    hasFiniteNumber(value, 'gain')
  );
}

/**
 * Runtime boundary for the existing HME TacticalSceneGraph.
 * This intentionally validates its stable public contract without cloning or
 * transforming the graph, so legacy engine data remains intact.
 */
export function isTacticalSceneGraph(value: unknown): value is TacticalSceneGraph {
  if (!isRecord(value)) return false;
  const ballStart = value.ballStart;

  return (
    hasString(value, 'id') &&
    value.version === 1 &&
    typeof value.createdAtIso === 'string' &&
    Number.isFinite(Date.parse(value.createdAtIso)) &&
    hasString(value, 'sourceScript') &&
    (value.language === 'ar' || value.language === 'en') &&
    (value.aspect === '9:16' || value.aspect === '16:9') &&
    hasString(value, 'conceptId') &&
    hasString(value, 'titleAr') &&
    hasString(value, 'titleEn') &&
    hasString(value, 'teachingObjectiveAr') &&
    hasString(value, 'teachingObjectiveEn') &&
    hasString(value, 'homeFormation') &&
    hasString(value, 'awayFormation') &&
    typeof value.durationSec === 'number' &&
    Number.isFinite(value.durationSec) &&
    value.durationSec > 0 &&
    typeof value.loop === 'boolean' &&
    isRecord(ballStart) &&
    hasFiniteNumber(ballStart, 'x') &&
    hasFiniteNumber(ballStart, 'y') &&
    hasFiniteNumber(ballStart, 'z') &&
    (ballStart.ownerActorId === null || typeof ballStart.ownerActorId === 'string') &&
    Array.isArray(value.players) &&
    value.players.every(isScenePlayer) &&
    Array.isArray(value.beats) &&
    value.beats.every(isSceneBeat) &&
    Array.isArray(value.actions) &&
    value.actions.every(isSceneAction) &&
    Array.isArray(value.cameras) &&
    value.cameras.every(isSceneCamera) &&
    Array.isArray(value.overlays) &&
    value.overlays.every(isSceneOverlay) &&
    Array.isArray(value.audioCues) &&
    value.audioCues.every(isSceneAudioCue)
  );
}

export const TacticalSceneGraphBoundarySchema = z.custom<TacticalSceneGraph>(
  isTacticalSceneGraph,
  { message: 'sceneGraph does not match the supported TacticalSceneGraph v1 contract.' }
);

/**
 * Canonical, versioned MAYDAN project envelope.
 *
 * Existing ReelProject, HqVideoProject and TacticalSceneGraph objects remain
 * owned by their current modules. This envelope links them through stable
 * source references while the adapters and migrations are introduced.
 */
export const MaydanProjectSchema = z
  .object({
    schemaVersion: z.literal(MAYDAN_PROJECT_SCHEMA_VERSION),
    id: NonEmptyIdSchema,
    title: z.string().trim().min(1).max(160),
    description: z.string().max(2000).default(''),
    createdAt: SafeTimestampSchema,
    updatedAt: SafeTimestampSchema,
    language: MaydanLanguageSchema.default('ar'),
    status: MaydanProjectStatusSchema.default('draft'),
    matchFormat: MaydanMatchFormatSchema.default('7v7'),
    teams: z.array(MaydanProjectTeamSchema).max(2).default([]),
    tacticalBrief: MaydanTacticalBriefSchema.default({
      sourceText: '',
      objective: '',
      context: 'content',
      constraints: [],
    }),
    tacticalPlan: MaydanTacticalPlanSchema.optional(),
    simulation: MaydanSimulationSettingsSchema.default({
      fixedStepHz: 60,
      seed: 1,
      deterministic: true,
      performancePreset: 'balanced',
    }),
    sceneGraph: TacticalSceneGraphBoundarySchema.optional(),
    assets: z.array(MaydanAssetReferenceSchema).max(1000).default([]),
    userEdits: z.array(MaydanUserEditSchema).max(5000).default([]),
    sourceReferences: z.array(MaydanSourceReferenceSchema).max(200).default([]),
    legacySnapshots: z.array(MaydanLegacySnapshotSchema).max(100).default([]),
    exportSettings: MaydanExportSettingsSchema.default({
      aspect: '9:16',
      fps: 30,
      durationSec: 30,
      width: 1080,
      height: 1920,
      includeVoiceover: false,
    }),
    qualityReport: MaydanQualityReportSchema.optional(),
    revisions: z.array(MaydanProjectRevisionSchema).max(500).default([]),
  })
  .superRefine((project, context) => {
    if (project.updatedAt < project.createdAt) {
      context.addIssue({
        code: 'custom',
        path: ['updatedAt'],
        message: 'updatedAt must be greater than or equal to createdAt.',
      });
    }

    const seenSides = new Set<string>();
    project.teams.forEach((team, index) => {
      if (seenSides.has(team.side)) {
        context.addIssue({
          code: 'custom',
          path: ['teams', index, 'side'],
          message: `Only one team snapshot per side is allowed (duplicate: ${team.side}).`,
        });
      }
      seenSides.add(team.side);
    });

    const seenSources = new Set<string>();
    project.sourceReferences.forEach((reference, index) => {
      const key = `${reference.system}::${reference.id}`;
      if (seenSources.has(key)) {
        context.addIssue({
          code: 'custom',
          path: ['sourceReferences', index],
          message: 'Duplicate source reference.',
        });
      }
      seenSources.add(key);
    });

    const seenSnapshots = new Set<string>();
    project.legacySnapshots.forEach((snapshot, index) => {
      const key = `${snapshot.system}::${snapshot.id}`;
      if (seenSnapshots.has(key)) {
        context.addIssue({
          code: 'custom',
          path: ['legacySnapshots', index],
          message: 'Duplicate legacy snapshot.',
        });
      }
      seenSnapshots.add(key);
    });
  });

export type MaydanProject = z.infer<typeof MaydanProjectSchema>;

export function validateMaydanProject(input: unknown):
  | { success: true; data: MaydanProject }
  | { success: false; errors: string[] } {
  const result = MaydanProjectSchema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data };
  }

  return {
    success: false,
    errors: result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'root';
      return `${path}: ${issue.message}`;
    }),
  };
}
