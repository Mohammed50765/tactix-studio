import {
  applyCinematicDirection,
} from '../../humanMotionEngine/director/cinematicDirector';
import { buildAutonomousSceneGraph } from '../../humanMotionEngine/director/autonomousDirector';
import {
  analyzeFootballScriptDeterministic,
  type FootballProductionPlan,
} from '../../humanMotionEngine/director/footballIntelligence';
import { runQualityControlAndAutoRepair, type QualityControlReport } from '../../humanMotionEngine/director/qualityControl';
import type { TacticalSceneGraph } from '../../humanMotionEngine/director/sceneGraph';
import { MaydanProjectSchema, type MaydanProject } from './projectSchema';

export interface MaydanProjectCompilationResult {
  project: MaydanProject;
  graph: TacticalSceneGraph;
  report: QualityControlReport;
  plan: FootballProductionPlan | null;
  source: 'deterministic-offline' | 'existing-scene';
}

function resolveProjectScript(project: MaydanProject): string {
  return [
    project.tacticalBrief.sourceText,
    project.tacticalBrief.objective,
    project.description,
    project.title,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 8000);
}

function toConfidence(plan: FootballProductionPlan): 'high' | 'moderate' | 'low' {
  if (plan.interpretationConfidence === 'high') return 'high';
  if (plan.interpretationConfidence === 'moderate') return 'moderate';
  return 'low';
}

/**
 * Compile a canonical project to the existing Human Motion Scene Graph.
 *
 * The compiler is intentionally deterministic and browser-local: no Gemini,
 * TTS, network requests, or paid service is required. Existing scene graphs
 * are quality-checked rather than discarded or re-generated.
 */
export function compileMaydanProjectForHumanMotion(
  input: unknown
): MaydanProjectCompilationResult {
  const project = MaydanProjectSchema.parse(input);
  let plan: FootballProductionPlan | null = null;
  let source: MaydanProjectCompilationResult['source'] = 'existing-scene';
  let graph = project.sceneGraph;

  if (!graph) {
    const script = resolveProjectScript(project);
    if (script.trim().length < 8) {
      throw new Error('This project has no usable tactical brief. Add a description or script before building a 3D scene.');
    }

    source = 'deterministic-offline';
    plan = analyzeFootballScriptDeterministic({
      script,
      targetDurationSec: project.exportSettings.durationSec,
      language: project.language,
      aspect: project.exportSettings.aspect,
    });
    graph = applyCinematicDirection(buildAutonomousSceneGraph(plan));
  }

  const qc = runQualityControlAndAutoRepair(graph, 2);
  const now = Math.max(Date.now(), project.createdAt, project.updatedAt);
  const revisionNumber = Math.max(0, ...project.revisions.map((revision) => revision.revision)) + 1;
  const revisionSummary = plan
    ? 'Compiled tactical brief into a deterministic Human Motion scene and ran bounded quality repair.'
    : 'Revalidated the existing Human Motion scene and applied bounded quality repair.';
  const revisions = [
    ...project.revisions,
    {
      revision: revisionNumber,
      savedAt: now,
      summary: revisionSummary,
    },
  ].slice(-500);

  const technicalIssues = qc.report.remainingIssues.map((issue) => ({
    id: issue.id,
    severity: issue.severity,
    category: issue.category,
    message: issue.message,
    repairable: issue.repairable,
  }));
  const tacticalReviewReasons = plan
    ? [
        ...(plan.interpretationConfidence !== 'high'
          ? ['Tactical interpretation is not high-confidence; a human review is required before export.']
          : []),
        ...plan.uncertainties,
        ...plan.unsupportedRequests,
      ]
    : project.tacticalPlan?.confidence === 'unresolved'
      ? ['The saved scene has no resolved tactical interpretation; review the original source before export.']
      : [];
  const tacticalIssues = tacticalReviewReasons.slice(0, 100).map((message, index) => ({
    id: `compiler_tactical_review_${index + 1}`,
    severity: 'warning' as const,
    category: 'tactical-completeness',
    message: message.slice(0, 1000),
    repairable: false,
  }));
  const qualityIssues = [...technicalIssues, ...tacticalIssues].slice(0, 500);
  const allGatesPassed = qc.report.passed && tacticalIssues.length === 0;

  const tacticalPlan = plan
    ? {
        conceptId: plan.conceptId,
        confidence: toConfidence(plan),
        homeFormation: plan.homeFormation,
        awayFormation: plan.awayFormation,
        principles: plan.beats.map((beat) => beat.titleAr).filter(Boolean).slice(0, 80),
        uncertainties: plan.uncertainties.slice(0, 80),
        unsupportedActions: plan.unsupportedRequests.slice(0, 80),
      }
    : project.tacticalPlan;

  const updatedProject = MaydanProjectSchema.parse({
    ...project,
    updatedAt: now,
    status: allGatesPassed ? 'ready-to-export' : 'review',
    tacticalPlan,
    sceneGraph: qc.graph,
    qualityReport: {
      checkedAt: now,
      passed: allGatesPassed,
      issues: qualityIssues,
    },
    exportSettings: {
      ...project.exportSettings,
      aspect: qc.graph.aspect,
      durationSec: qc.graph.durationSec,
      width: qc.graph.aspect === '16:9' ? 1920 : 1080,
      height: qc.graph.aspect === '16:9' ? 1080 : 1920,
    },
    revisions,
  });

  return {
    project: updatedProject,
    graph: qc.graph,
    report: qc.report,
    plan,
    source,
  };
}
