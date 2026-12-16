import { ProductionViewportAspect } from '../types';
import {
  deserializeSceneGraph,
  DirectorLanguage,
  serializeSceneGraph,
  TacticalSceneGraph,
} from './sceneGraph';

export interface SavedDirectorProject {
  id: string;
  title: string;
  language: DirectorLanguage;
  aspect: ProductionViewportAspect;
  updatedAtIso: string;
  sceneGraphJson: string;
}

const STORAGE_KEY = 'maydan_autonomous_director_projects_v1';

export function listSavedDirectorProjects(): SavedDirectorProject[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedDirectorProject[]) : [];
  } catch {
    return [];
  }
}

export function saveDirectorProject(graph: TacticalSceneGraph): SavedDirectorProject[] {
  const existing = listSavedDirectorProjects();
  const title = graph.language === 'ar' ? graph.titleAr : graph.titleEn;
  const entry: SavedDirectorProject = {
    id: graph.id,
    title,
    language: graph.language,
    aspect: graph.aspect,
    updatedAtIso: new Date().toISOString(),
    sceneGraphJson: serializeSceneGraph(graph),
  };

  const next = [entry, ...existing.filter((p) => p.id !== graph.id)].slice(0, 16);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors gracefully
    }
  }
  return next;
}

export function loadDirectorProjectGraph(project: SavedDirectorProject): TacticalSceneGraph {
  return deserializeSceneGraph(project.sceneGraphJson);
}

export function deleteSavedDirectorProject(projectId: string): SavedDirectorProject[] {
  const next = listSavedDirectorProjects().filter((p) => p.id !== projectId);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}
