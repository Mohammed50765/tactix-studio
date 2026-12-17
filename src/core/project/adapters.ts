import type { HqVideoProject } from '../../hq/types';
import type { IdeaRecord } from '../../factory/types';
import type { TacticalSceneGraph } from '../../humanMotionEngine/director/sceneGraph';
import {
  MaydanProjectSchema,
  type MaydanProject,
} from './projectSchema';

export interface SceneGraphProjectOptions {
  id?: string;
  title?: string;
  description?: string;
  createdAt?: number;
  updatedAt?: number;
  status?: MaydanProject['status'];
  matchFormat?: MaydanProject['matchFormat'];
  homeTeamName?: string;
  awayTeamName?: string;
  tacticalConfidence?: 'high' | 'moderate' | 'low' | 'unresolved';
  principles?: string[];
  uncertainties?: string[];
  unsupportedActions?: string[];
  sourceReferences?: MaydanProject['sourceReferences'];
  simulation?: Partial<MaydanProject['simulation']>;
  exportSettings?: Partial<MaydanProject['exportSettings']>;
}

function inferMatchFormat(graph: TacticalSceneGraph): MaydanProject['matchFormat'] {
  const homeCount = graph.players.filter((player) => player.team === 'home').length;
  const awayCount = graph.players.filter((player) => player.team === 'away').length;

  if (homeCount !== awayCount) return 'custom';

  switch (homeCount) {
    case 5:
      return '5v5';
    case 6:
      return '6v6';
    case 7:
      return '7v7';
    case 8:
      return '8v8';
    case 11:
      return '11v11';
    default:
      return 'custom';
  }
}

function resolveCreatedAt(graph: TacticalSceneGraph, override?: number): number {
  if (override !== undefined) return override;
  const parsed = Date.parse(graph.createdAtIso);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : Date.now();
}

/**
 * Adapter from the existing Human Motion Director graph into the canonical
 * MAYDAN project envelope. The source graph is retained unchanged; this
 * function does not move it into a new renderer or discard existing fields.
 */
export function createMaydanProjectFromSceneGraph(
  graph: TacticalSceneGraph,
  options: SceneGraphProjectOptions = {}
): MaydanProject {
  const createdAt = resolveCreatedAt(graph, options.createdAt);
  const updatedAt = options.updatedAt ?? createdAt;
  const title =
    options.title?.trim() ||
    (graph.language === 'ar' ? graph.titleAr : graph.titleEn).trim() ||
    `MAYDAN ${graph.id}`;
  const width = graph.aspect === '16:9' ? 1920 : 1080;
  const height = graph.aspect === '16:9' ? 1080 : 1920;
  const objective =
    graph.language === 'ar' ? graph.teachingObjectiveAr : graph.teachingObjectiveEn;

  return MaydanProjectSchema.parse({
    schemaVersion: 1,
    id: options.id ?? graph.id,
    title,
    description: options.description ?? objective,
    createdAt,
    updatedAt,
    language: graph.language,
    status: options.status ?? 'draft',
    matchFormat: options.matchFormat ?? inferMatchFormat(graph),
    teams: [
      {
        id: 'home',
        name: options.homeTeamName?.trim() || 'Home',
        side: 'home',
        formation: graph.homeFormation,
      },
      {
        id: 'away',
        name: options.awayTeamName?.trim() || 'Away',
        side: 'away',
        formation: graph.awayFormation,
      },
    ],
    tacticalBrief: {
      sourceText: graph.sourceScript,
      objective,
      context: 'content',
      constraints: [],
    },
    tacticalPlan: {
      conceptId: graph.conceptId,
      confidence: options.tacticalConfidence ?? 'unresolved',
      homeFormation: graph.homeFormation,
      awayFormation: graph.awayFormation,
      principles: options.principles ?? [],
      uncertainties: options.uncertainties ?? [],
      unsupportedActions: options.unsupportedActions ?? [],
    },
    simulation: {
      fixedStepHz: 60,
      seed: 1,
      deterministic: true,
      performancePreset: 'balanced',
      ...options.simulation,
    },
    sceneGraph: graph,
    assets: [],
    sourceReferences: options.sourceReferences ?? [],
    userEdits: [],
    exportSettings: {
      aspect: graph.aspect,
      fps: 30,
      durationSec: graph.durationSec,
      width,
      height,
      includeVoiceover: false,
      ...options.exportSettings,
    },
    revisions: [],
  });
}


/**
 * Converts an HQ project into the canonical envelope while preserving the
 * complete original HQ object as a version-independent source snapshot.
 *
 * HQ's current blueprint format is not a Human Motion TacticalSceneGraph.
 * This adapter therefore does NOT manufacture a scene graph or claim that
 * HQ motion data is already executable by the Babylon.js engine.
 */
export function createMaydanProjectFromHqProject(
  project: HqVideoProject,
  options: { language?: 'ar' | 'en' } = {}
): MaydanProject {
  const language = options.language ?? project.audioLanguageGenerated ?? 'ar';
  const title =
    (language === 'ar' ? project.titleAr : project.titleEn).trim() ||
    `MAYDAN HQ ${project.id}`;
  const sourceText =
    project.ceoBrief?.trim() ||
    (language === 'ar' ? project.tacticalSummaryAr : project.tacticalSummaryEn);
  const objective =
    language === 'ar' ? project.tacticalSummaryAr : project.tacticalSummaryEn;
  const scenePrinciples = project.blueprint.scenes
    .map((scene) => (language === 'ar' ? scene.captionAR : scene.captionEN))
    .filter((line) => line.trim().length > 0)
    .slice(0, 80);
  const exportDuration = Math.max(1, Math.min(3600, project.blueprint.durationSec || 30));

  return MaydanProjectSchema.parse({
    schemaVersion: 1,
    id: project.id,
    title,
    description: objective,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    language,
    status: 'review',
    matchFormat: project.pitchType,
    teams: [
      { id: 'home', name: 'MAYDAN', side: 'home' },
      { id: 'away', name: 'Opposition', side: 'away' },
    ],
    tacticalBrief: {
      sourceText,
      objective,
      context: 'content',
      constraints: project.geometryNotes.slice(0, 40),
    },
    tacticalPlan: {
      conceptId: `hq:${project.format}`,
      confidence: 'unresolved',
      principles: scenePrinciples,
      uncertainties: [
        'HQ blueprint is preserved as a source snapshot and has not yet been compiled into the HME TacticalSceneGraph.',
        ...project.geometryNotes.slice(0, 79),
      ],
      unsupportedActions: [],
    },
    simulation: {
      fixedStepHz: 60,
      seed: 1,
      deterministic: true,
      performancePreset: 'balanced',
    },
    assets: [],
    sourceReferences: [{ system: 'hq-video-project', id: project.id }],
    legacySnapshots: [{
      system: 'hq-video-project',
      id: project.id,
      capturedAt: Date.now(),
      payload: project as unknown as Record<string, unknown>,
    }],
    exportSettings: {
      aspect: '9:16',
      fps: 30,
      durationSec: exportDuration,
      width: 1080,
      height: 1920,
      includeVoiceover: false,
    },
    userEdits: [],
    revisions: [],
  });
}


/**
 * Adapter for the Factory idea bank. The complete IdeaRecord (including its
 * production package, scoring, duplicate analysis and editorial metadata) is
 * retained as a legacy snapshot. Factory keyframes are not mislabeled as HME
 * motion: sceneGraph remains absent until a real compiler exists.
 */
export function createMaydanProjectFromFactoryIdea(
  idea: IdeaRecord,
  options: { language?: 'ar' | 'en' } = {}
): MaydanProject {
  const language = options.language ?? 'ar';
  const production = idea.production;
  const sceneLines = production?.scenes.flatMap((scene) => [
    scene.voiceLine,
    scene.visualDirection,
    scene.ballAndSpaceNotes,
  ]) ?? [];
  const sourceText = [
    idea.hookPreview,
    idea.situation,
    idea.problemSummary,
    idea.tacticalSolution,
    production?.fullVoiceoverScript ?? '',
    ...sceneLines,
  ].filter((line) => line.trim().length > 0).join('\n').slice(0, 8000);
  const title = idea.title.trim() || `MAYDAN Factory ${idea.id}`;
  const createdAt = Number.isFinite(idea.createdAt) && idea.createdAt >= 0
    ? Math.floor(idea.createdAt)
    : Date.now();
  const updatedAt = Math.max(
    createdAt,
    Number.isFinite(idea.updatedAt) && idea.updatedAt >= 0
      ? Math.floor(idea.updatedAt)
      : createdAt
  );
  const status: MaydanProject['status'] =
    idea.status === 'تم نشره' ? 'exported'
      : idea.status === 'تم إنتاجه' ? 'review'
        : idea.status === 'جاهز للإنتاج' ? 'ready-to-export'
          : idea.status === 'مرفوض' ? 'archived'
            : 'draft';
  const durationSec = production?.totalDurationSec;
  const safeDuration = Number.isFinite(durationSec) && (durationSec ?? 0) > 0
    ? Math.min(3600, durationSec as number)
    : 30;

  return MaydanProjectSchema.parse({
    schemaVersion: 1,
    id: `factory:${idea.id}`,
    title,
    description: idea.problemSummary.slice(0, 2000),
    createdAt,
    updatedAt,
    language,
    status,
    matchFormat: idea.pitchFormat,
    teams: [],
    tacticalBrief: {
      sourceText,
      objective: idea.tacticalSolution.slice(0, 1000),
      context: 'content',
      constraints: [
        `Pillar: ${idea.pillar}`,
        `Cognitive format: ${idea.cognitiveFormat}`,
        `Evidence tier: ${idea.demand.evidenceTier}`,
      ],
    },
    tacticalPlan: {
      conceptId: `factory:${idea.pillar}:${idea.cognitiveFormat}`,
      confidence: 'unresolved',
      principles: [
        idea.tacticalSolution,
        ...(production?.scenes.map((scene) => scene.visualDirection) ?? []),
      ].filter((line) => line.trim().length > 0).slice(0, 80),
      uncertainties: [
        'Factory production keyframes are preserved in the source snapshot and have not been compiled into an executable HME TacticalSceneGraph.',
        ...(idea.duplicateCheck.status === 'مشابهة' || idea.duplicateCheck.status === 'مكررة'
          ? [`Archive similarity status: ${idea.duplicateCheck.status}`]
          : []),
      ].slice(0, 80),
      unsupportedActions: [],
    },
    simulation: {
      fixedStepHz: 60,
      seed: 1,
      deterministic: true,
      performancePreset: 'balanced',
    },
    assets: [],
    sourceReferences: [{ system: 'factory-idea', id: idea.id }],
    legacySnapshots: [{
      system: 'factory-idea',
      id: idea.id,
      capturedAt: Date.now(),
      payload: idea as unknown as Record<string, unknown>,
    }],
    exportSettings: {
      aspect: production?.matchCut ? '16:9' : '9:16',
      fps: 30,
      durationSec: safeDuration,
      width: production?.matchCut ? 1920 : 1080,
      height: production?.matchCut ? 1080 : 1920,
      includeVoiceover: Boolean(production?.fullVoiceoverScript.trim()),
    },
    userEdits: [],
    revisions: [],
  });
}
