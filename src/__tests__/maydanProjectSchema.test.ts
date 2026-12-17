import { describe, expect, it } from 'vitest';
import {
  MAYDAN_PROJECT_SCHEMA_VERSION,
  MaydanProjectSchema,
  TacticalSceneGraphBoundarySchema,
  validateMaydanProject,
} from '../core/project/projectSchema';
import {
  createMaydanProjectFromFactoryIdea,
  createMaydanProjectFromHqProject,
  createMaydanProjectFromSceneGraph,
} from '../core/project/adapters';
import type { TacticalSceneGraph } from '../humanMotionEngine/director/sceneGraph';
import type { HqVideoProject } from '../hq/types';
import type { IdeaRecord } from '../factory/types';

function validSceneGraph(): TacticalSceneGraph {
  const players = Array.from({ length: 14 }, (_, index) => {
    const isHome = index < 7;
    const slot = index % 7;
    return {
      id: `${isHome ? 'home' : 'away'}-${slot + 1}`,
      label: `${isHome ? 'Home' : 'Away'} ${slot + 1}`,
      jerseyNumber: slot + 1,
      team: isHome ? 'home' as const : 'away' as const,
      role: slot === 6 ? 'ST' as const : 'CM' as const,
      startX: (slot - 3) * 2,
      startZ: isHome ? -10 + slot : 10 - slot,
      startHeadingDeg: isHome ? 0 : 180,
      startsWithBall: isHome && slot === 3,
    };
  });

  return {
    id: 'scene-press-escape',
    version: 1,
    createdAtIso: '2026-12-17T00:00:00.000Z',
    sourceScript: 'استدرج الضغط ثم غيّر جهة اللعب.',
    language: 'ar',
    aspect: '16:9',
    conceptId: 'press-escape-231',
    titleAr: 'كسر الضغط',
    titleEn: 'Press Escape',
    teachingObjectiveAr: 'استدراج الضغط ثم الخروج عبر الجهة العكسية.',
    teachingObjectiveEn: 'Bait pressure and switch to the weak side.',
    homeFormation: '2-3-1',
    awayFormation: '3-2-1',
    durationSec: 18,
    loop: false,
    ballStart: { x: 0, y: 0.115, z: -8, ownerActorId: 'home-4' },
    players,
    beats: [{
      id: 'beat-1',
      order: 1,
      startSec: 0,
      endSec: 18,
      titleAr: 'استدراج الضغط',
      titleEn: 'Invite the Press',
      narrationAr: 'يتقدم حامل الكرة لاستدراج الضغط.',
      narrationEn: 'The ball carrier advances to invite pressure.',
      captionAr: 'استدرج ثم غيّر',
      captionEn: 'Bait and Switch',
      explanationAr: 'فتح المساحة في الجهة العكسية.',
      explanationEn: 'Open the weak-side space.',
      tone: 'gold',
    }],
    actions: [{
      id: 'action-pass-1',
      beatId: 'beat-1',
      timeSec: 4,
      actorId: 'home-4',
      type: 'pass',
      targetActorId: 'home-7',
      executionSource: 'mocap-clip',
      clipOrMethodLabel: 'CMU_Soccer_Pass',
    }],
    cameras: [{
      id: 'camera-1',
      timeSec: 0,
      preset: 'broadcast',
      focusActorId: 'ball',
      durationSec: 18,
      transition: 'cut',
    }],
    overlays: [{
      id: 'overlay-1',
      beatId: 'beat-1',
      startSec: 0,
      endSec: 18,
      kind: 'caption',
      textAr: 'استدرج ثم غيّر',
      textEn: 'Bait and Switch',
      position: 'bottom',
      tone: 'gold',
      rtl: true,
    }],
    audioCues: [{
      id: 'audio-1',
      timeSec: 0,
      durationSec: 18,
      kind: 'narration-beat',
      label: 'Invite the Press',
      text: 'يتقدم حامل الكرة لاستدراج الضغط.',
      gain: 1,
    }],
  };
}

function validProject() {
  return {
    schemaVersion: MAYDAN_PROJECT_SCHEMA_VERSION,
    id: 'maydan-project-001',
    title: '7v7 press escape',
    createdAt: 1_800_000_000_000,
    updatedAt: 1_800_000_000_000,
    language: 'en',
    matchFormat: '7v7',
    tacticalBrief: {
      sourceText: 'Build from the left, bait pressure and switch to the weak side.',
      objective: 'Teach a controlled press escape.',
    },
  };
}

describe('canonical MAYDAN project contract', () => {
  it('accepts a minimal project and supplies backward-compatible defaults', () => {
    const result = MaydanProjectSchema.safeParse(validProject());

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.schemaVersion).toBe(1);
    expect(result.data.teams).toEqual([]);
    expect(result.data.assets).toEqual([]);
    expect(result.data.sourceReferences).toEqual([]);
    expect(result.data.exportSettings.fps).toBe(30);
    expect(result.data.exportSettings.includeVoiceover).toBe(false);
  });

  it('rejects unknown schema versions instead of silently interpreting them', () => {
    const result = validateMaydanProject({
      ...validProject(),
      schemaVersion: 2,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.some((error) => error.includes('schemaVersion'))).toBe(true);
    }
  });

  it('rejects timestamps that would move project state backwards', () => {
    const result = validateMaydanProject({
      ...validProject(),
      createdAt: 1_800_000_000_100,
      updatedAt: 1_800_000_000_000,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.some((error) => error.includes('updatedAt'))).toBe(true);
    }
  });

  it('rejects a scene graph that only looks like an ID/version placeholder', () => {
    const result = validateMaydanProject({
      ...validProject(),
      sceneGraph: { id: 'scene-1', version: 1 },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.some((error) => error.includes('sceneGraph'))).toBe(true);
    }
  });

  it('preserves explicit links to existing MAYDAN subsystems', () => {
    const result = MaydanProjectSchema.safeParse({
      ...validProject(),
      sourceReferences: [
        { system: 'reel-project', id: 'reel-123' },
        { system: 'hq-video-project', id: 'hq-456' },
        { system: 'director-project', id: 'director-789' },
      ],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.sourceReferences).toHaveLength(3);
    }
  });

  it('supports all required match formats, including 8v8 compatibility', () => {
    for (const matchFormat of ['5v5', '6v6', '7v7', '8v8', '11v11', 'custom']) {
      const result = MaydanProjectSchema.safeParse({
        ...validProject(),
        matchFormat,
      });
      expect(result.success, `format ${matchFormat} should be accepted`).toBe(true);
    }
  });

  it('returns readable field paths for invalid data', () => {
    const result = validateMaydanProject({
      ...validProject(),
      exportSettings: { fps: 24 },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.some((error) => error.includes('exportSettings'))).toBe(true);
    }
  });
});

describe('TacticalSceneGraph project adapter', () => {
  it('accepts a complete existing v1 Human Motion Scene Graph', () => {
    const graph = validSceneGraph();
    expect(TacticalSceneGraphBoundarySchema.safeParse(graph).success).toBe(true);
  });

  it('converts an existing scene graph without dropping its tactical data', () => {
    const graph = validSceneGraph();
    const project = createMaydanProjectFromSceneGraph(graph, {
      sourceReferences: [{ system: 'director-project', id: 'saved-director-1' }],
      homeTeamName: 'MAYDAN Gold',
      awayTeamName: 'Opposition',
    });

    expect(project.id).toBe(graph.id);
    expect(project.matchFormat).toBe('7v7');
    expect(project.teams.map((team) => team.name)).toEqual(['MAYDAN Gold', 'Opposition']);
    expect(project.tacticalBrief.sourceText).toBe(graph.sourceScript);
    expect(project.sceneGraph).toEqual(graph);
    expect(project.exportSettings).toMatchObject({
      aspect: '16:9',
      width: 1920,
      height: 1080,
      durationSec: 18,
      includeVoiceover: false,
    });
    expect(project.sourceReferences).toEqual([
      { system: 'director-project', id: 'saved-director-1' },
    ]);
  });

  it('does not silently infer a supported match format from unbalanced teams', () => {
    const graph = validSceneGraph();
    graph.players = graph.players.slice(0, 13);
    const project = createMaydanProjectFromSceneGraph(graph);
    expect(project.matchFormat).toBe('custom');
  });
});


describe('MAYDAN HQ source adapter', () => {
  it('preserves the full HQ project snapshot without pretending it is an HME scene graph', () => {
    const hqProject = {
      id: 'hq-project-001',
      createdAt: 1_800_000_000_000,
      updatedAt: 1_800_000_000_500,
      status: 'approved',
      titleAr: 'الخروج من الضغط',
      titleEn: 'Press Escape',
      pitchType: '7v7',
      format: 'tactical_breakdown',
      psychologyAngleAr: 'استدراج الخصم',
      psychologyAngleEn: 'Invite the opponent',
      tacticalSummaryAr: 'استدرج الضغط ثم انقل اللعب للجهة البعيدة.',
      tacticalSummaryEn: 'Invite pressure and switch to the far side.',
      hookCandidatesAr: [],
      hookCandidatesEn: [],
      selectedHookAr: 'اسحب الضغط أولاً',
      selectedHookEn: 'Pull the press first',
      loopBridgeAr: '',
      loopBridgeEn: '',
      qaScore: {
        skipKiller: 18,
        humanityAntiAi: 18,
        visualPacing: 14,
        tacticalAccuracy: 14,
        seamlessLoop: 14,
        shareCommentHook: 14,
        total: 92,
      },
      qaRounds: 0,
      revisions: [],
      warRoomLog: [],
      blueprint: {
        id: 'blueprint-001',
        pitchType: '7v7',
        format: 'tactical_breakdown',
        durationSec: 24,
        freezeAtSec: 4,
        scenes: [],
      },
      sfxTimeline: [],
      publishPack: {
        coverA_AR: '',
        coverB_AR: '',
        coverA_EN: '',
        coverB_EN: '',
        captionAR: '',
        captionEN: '',
        pinnedCommentAR: '',
        pinnedCommentEN: '',
        hashtagsAR: [],
        hashtagsEN: [],
      },
      geometryChecksPassed: true,
      geometryNotes: [],
    } as unknown as HqVideoProject;

    const project = createMaydanProjectFromHqProject(hqProject);

    expect(project.id).toBe(hqProject.id);
    expect(project.matchFormat).toBe('7v7');
    expect(project.sceneGraph).toBeUndefined();
    expect(project.sourceReferences).toEqual([
      { system: 'hq-video-project', id: hqProject.id },
    ]);
    expect(project.legacySnapshots[0]?.payload).toEqual(hqProject);
    expect(project.tacticalPlan?.confidence).toBe('unresolved');
    expect(project.tacticalPlan?.uncertainties[0]).toContain('has not yet been compiled');
  });
});


describe('MAYDAN Factory idea adapter', () => {
  it('links a Factory idea and preserves its complete editorial and production record', () => {
    const idea = {
      id: 'factory-idea-001',
      title: 'Third-man escape',
      pitchFormat: '7v7',
      pillar: 'off_ball',
      cognitiveFormat: 'فخ تكتيكي',
      situation: 'The opponent presses the left side.',
      problemSummary: 'The ball carrier has no forward lane.',
      tacticalSolution: 'Use the third player to escape pressure.',
      hookPreview: 'Why does the press fail here?',
      status: 'جاهز للإنتاج',
      demand: { evidenceTier: 'فرضية إبداعية تحتاج اختباراً' },
      duplicateCheck: { status: 'جديدة' },
      production: {
        fullVoiceoverScript: 'Invite pressure, then release the third man.',
        totalDurationSec: 28,
        scenes: [{
          voiceLine: 'Draw the defender.',
          visualDirection: 'The third player moves into the blind side.',
          ballAndSpaceNotes: 'Keep the central lane open.',
        }],
      },
      createdAt: 1_800_000_000_000,
      updatedAt: 1_800_000_000_500,
    } as unknown as IdeaRecord;

    const project = createMaydanProjectFromFactoryIdea(idea, { language: 'en' });

    expect(project.id).toBe('factory:factory-idea-001');
    expect(project.matchFormat).toBe('7v7');
    expect(project.status).toBe('ready-to-export');
    expect(project.tacticalBrief.sourceText).toContain('Invite pressure');
    expect(project.tacticalPlan?.confidence).toBe('unresolved');
    expect(project.sceneGraph).toBeUndefined();
    expect(project.sourceReferences).toEqual([
      { system: 'factory-idea', id: idea.id },
    ]);
    expect(project.legacySnapshots[0]?.payload).toEqual(idea);
    expect(project.exportSettings).toMatchObject({
      durationSec: 28,
      includeVoiceover: true,
      aspect: '9:16',
    });
  });
});
