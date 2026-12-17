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
