import { describe, expect, it } from 'vitest';
import {
  MemoryMaydanProjectRepository,
} from '../core/project/projectRepository';
import { MaydanProjectSchema } from '../core/project/projectSchema';

function createProject(id: string, updatedAt: number) {
  return MaydanProjectSchema.parse({
    schemaVersion: 1,
    id,
    title: `Project ${id}`,
    createdAt: 100,
    updatedAt,
    language: 'en',
    matchFormat: '7v7',
    tacticalBrief: { sourceText: 'Build from the back.' },
  });
}

describe('MAYDAN project repository', () => {
  it('validates, saves and reloads a canonical project', async () => {
    const repository = new MemoryMaydanProjectRepository();
    const saved = await repository.save(createProject('project-a', 200));
    const loaded = await repository.get('project-a');

    expect(saved.id).toBe('project-a');
    expect(loaded).toEqual(saved);
    expect(loaded?.exportSettings.fps).toBe(30);
  });

  it('upserts by project id and returns projects in most-recently-updated order', async () => {
    const repository = new MemoryMaydanProjectRepository();
    await repository.save(createProject('older', 150));
    await repository.save(createProject('newer', 300));
    await repository.save({
      ...createProject('older', 150),
      title: 'Updated older project',
      updatedAt: 400,
    });

    const projects = await repository.list();
    expect(projects.map((project) => project.id)).toEqual(['older', 'newer']);
    expect(projects[0]?.title).toBe('Updated older project');
  });

  it('does not expose mutable references to stored project objects', async () => {
    const repository = new MemoryMaydanProjectRepository();
    const saved = await repository.save(createProject('immutable-copy', 200));
    saved.title = 'Mutated outside the repository';

    const loaded = await repository.get('immutable-copy');
    expect(loaded?.title).toBe('Project immutable-copy');
  });

  it('rejects invalid projects instead of writing malformed state', async () => {
    const repository = new MemoryMaydanProjectRepository();
    await expect(repository.save({ id: '', title: 'Invalid' })).rejects.toThrow();
    expect(await repository.list()).toEqual([]);
  });

  it('deletes only the requested project', async () => {
    const repository = new MemoryMaydanProjectRepository();
    await repository.save(createProject('keep', 100));
    await repository.save(createProject('remove', 200));

    await repository.delete('remove');

    expect(await repository.get('remove')).toBeNull();
    expect((await repository.list()).map((project) => project.id)).toEqual(['keep']);
  });
});
