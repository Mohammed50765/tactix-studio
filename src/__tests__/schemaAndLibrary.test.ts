import { describe, expect, it } from 'vitest';
import {
  TEMPLATE_LIBRARY,
  filterTemplates,
  getAllTemplates,
  getDefaultTemplate,
} from '../library/index';
import { buildAiReelFactoryPrompt, importProjectsFromJson } from '../library/jsonFactory';
import { ReelProjectSchema, validateProject } from '../schema/projectSchema';

describe('projectSchema & Tactics Library', () => {
  it('accepts valid ReelProject objects and rejects malformed input with exact paths', () => {
    const valid = getDefaultTemplate();
    const ok = validateProject(valid);
    expect(ok.success).toBe(true);

    const broken = structuredClone(valid);
    broken.scenes[0]!.players[0]!.x = 1.45; // invalid > 1
    broken.scenes[0]!.events.push({
      id: 'bad-ev',
      type: 'pass',
      startRatio: 0.8,
      endRatio: 0.2, // invalid endRatio < startRatio
      from: { x: 0.2, y: 0.2 },
      to: { x: 0.5, y: 0.5 },
      curveOffset: 0.1,
    });

    const bad = validateProject(broken);
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(bad.errors.some((e) => e.includes('players.0.x'))).toBe(true);
      expect(bad.errors.some((e) => e.includes('endRatio'))).toBe(true);
    }
  });

  it('ships at least 16 built-in templates that ALL pass strict Zod validation with 0..1 coords and Arabic scripts', () => {
    const all = getAllTemplates();
    expect(all.length).toBeGreaterThanOrEqual(16);
    expect(TEMPLATE_LIBRARY.length).toBe(all.length);

    for (const tpl of all) {
      const parsed = ReelProjectSchema.safeParse(tpl);
      expect(parsed.success, `Template ${tpl.id} failed validation`).toBe(true);
      expect(tpl.scenes.length).toBeGreaterThanOrEqual(3);

      for (const scene of tpl.scenes) {
        expect(scene.narrationText.trim().length).toBeGreaterThan(8);
        // Verify Arabic script characters exist
        expect(/[\u0600-\u06FF]/.test(scene.narrationText)).toBe(true);
        for (const pl of scene.players) {
          expect(pl.x).toBeGreaterThanOrEqual(0);
          expect(pl.x).toBeLessThanOrEqual(1);
          expect(pl.y).toBeGreaterThanOrEqual(0);
          expect(pl.y).toBeLessThanOrEqual(1);
        }
      }
    }

    // Confirm flagship templates exist
    expect(all.some((t) => t.name.includes('دليل السداسي الكامل'))).toBe(true);
    expect(all.some((t) => t.name.includes('الرقم 10 مو لاعب واحد'))).toBe(true);
  });

  it('filters templates accurately by category and Arabic search query', () => {
    const no10 = filterTemplates('positions', 'الرقم 10');
    expect(no10.length).toBeGreaterThanOrEqual(1);
    expect(no10[0]?.project.id).toBe('tpl-pos-no10-3roles');

    const pack11 = filterTemplates('11v11', '');
    expect(pack11.length).toBe(2);
  });

  it('imports single & batch JSON via jsonFactory and surfaces [JSON/SCHEMA_ERROR] cleanly', () => {
    const sample = getDefaultTemplate();
    const singleRes = importProjectsFromJson(JSON.stringify(sample));
    expect(singleRes.success).toBe(true);
    if (singleRes.success) {
      expect(singleRes.projects.length).toBe(1);
    }

    const batchRes = importProjectsFromJson(JSON.stringify([sample, sample]));
    expect(batchRes.success).toBe(true);
    if (batchRes.success) {
      expect(batchRes.projects.length).toBe(2);
    }

    const badSchema = importProjectsFromJson(JSON.stringify({ name: 'Incomplete', scenes: [] }));
    expect(badSchema.success).toBe(false);
    if (!badSchema.success) {
      expect(badSchema.code).toBe('JSON/SCHEMA_ERROR');
      expect(badSchema.message).toContain('[JSON/SCHEMA_ERROR]');
    }

    const prompt = buildAiReelFactoryPrompt('تكتيك الضغط العالي');
    expect(prompt).toContain('ReelProject');
    expect(prompt).toContain('تكتيك الضغط العالي');
  });
});
