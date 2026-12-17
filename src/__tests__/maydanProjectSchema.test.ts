import { describe, expect, it } from 'vitest';
import {
  MAYDAN_PROJECT_SCHEMA_VERSION,
  MaydanProjectSchema,
  validateMaydanProject,
} from '../core/project/projectSchema';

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
