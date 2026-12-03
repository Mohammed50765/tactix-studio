import { type ReelProject, ReelProjectSchema } from '../schema/projectSchema';
import { PACK_11V11_TEMPLATES } from './pack11v11';
import { PACK_6V6_TEMPLATES } from './pack6v6';
import { PACK_POSITIONS_TEMPLATES } from './packPositions';
import { PACK_VIRAL_HOOKS_TEMPLATES } from './packViralHooks';

export type TemplateCategory = 'all' | '6v6' | 'positions' | 'viral' | '11v11';

export interface LibraryEntry {
  category: Exclude<TemplateCategory, 'all'>;
  categoryLabelAr: string;
  project: ReelProject;
}

const RAW_ENTRIES: LibraryEntry[] = [
  ...PACK_6V6_TEMPLATES.map((project) => ({
    category: '6v6' as const,
    categoryLabelAr: 'السداسي والسباعي',
    project,
  })),
  ...PACK_POSITIONS_TEMPLATES.map((project) => ({
    category: 'positions' as const,
    categoryLabelAr: 'شرح المراكز',
    project,
  })),
  ...PACK_VIRAL_HOOKS_TEMPLATES.map((project) => ({
    category: 'viral' as const,
    categoryLabelAr: 'تحديات فايرال',
    project,
  })),
  ...PACK_11V11_TEMPLATES.map((project) => ({
    category: '11v11' as const,
    categoryLabelAr: 'تكتيك 11v11',
    project,
  })),
];

/**
 * Strictly validates all 16+ built-in templates against ReelProjectSchema on load.
 */
export const TEMPLATE_LIBRARY: LibraryEntry[] = RAW_ENTRIES.map((entry) => ({
  ...entry,
  project: ReelProjectSchema.parse(entry.project),
}));

export function getAllTemplates(): ReelProject[] {
  return TEMPLATE_LIBRARY.map((e) => e.project);
}

export function getDefaultTemplate(): ReelProject {
  const first = TEMPLATE_LIBRARY[0];
  if (!first) {
    throw new Error('Template library is empty');
  }
  return structuredClone(first.project);
}

export function filterTemplates(
  category: TemplateCategory,
  searchQuery: string
): LibraryEntry[] {
  const q = searchQuery.trim().toLowerCase();
  return TEMPLATE_LIBRARY.filter((entry) => {
    if (category !== 'all' && entry.category !== category) {
      return false;
    }
    if (!q) return true;
    const inName = entry.project.name.toLowerCase().includes(q);
    const inFormat = entry.project.format.toLowerCase().includes(q);
    const inScenes = entry.project.scenes.some(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q) ||
        s.narrationText.toLowerCase().includes(q)
    );
    return inName || inFormat || inScenes;
  });
}

export function cloneTemplateAsNewProject(template: ReelProject): ReelProject {
  const copy = structuredClone(template);
  copy.id = `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  copy.updatedAt = Date.now();
  return copy;
}
