import { HqState } from './types';

/**
 * Version 2 storage key — ZERO mock data, ZERO pre-baked seed projects, ZERO fallback templates.
 * Only genuinely generated user projects from real Gemini API runs are stored here.
 */
export const HQ_STORAGE_KEY = 'maydan_hq_autonomous_studio_v2';

export function buildEmptyHqState(): HqState {
  return {
    version: 2,
    projects: [],
    memory: [],
    warRoomFeed: [],
    selectedProjectId: null,
  };
}

export function serializeHqState(state: HqState): string {
  return JSON.stringify(state);
}

export function deserializeHqState(raw: string | null): HqState {
  if (!raw) return buildEmptyHqState();
  try {
    const parsed = JSON.parse(raw) as Partial<HqState>;
    if (parsed && parsed.version === 2 && Array.isArray(parsed.projects)) {
      // Strip any legacy seed IDs defensively so zero mock videos can ever appear
      const cleanProjects = parsed.projects.filter(
        (p) => p && typeof p.id === 'string' && !p.id.startsWith('hq-reel-seed-')
      );
      const cleanMemory = Array.isArray(parsed.memory)
        ? parsed.memory.filter((m) => m && typeof m.id === 'string' && !m.id.startsWith('mem-seed-'))
        : [];
      const cleanFeed = Array.isArray(parsed.warRoomFeed)
        ? parsed.warRoomFeed.filter(
            (msg) => msg && typeof msg.id === 'string' && !msg.id.startsWith('seed-msg-')
          )
        : [];

      const validSelected =
        typeof parsed.selectedProjectId === 'string' &&
        cleanProjects.some((p) => p.id === parsed.selectedProjectId)
          ? parsed.selectedProjectId
          : cleanProjects[0]?.id ?? null;

      return {
        version: 2,
        projects: cleanProjects,
        memory: cleanMemory,
        warRoomFeed: cleanFeed,
        selectedProjectId: validSelected,
      };
    }
  } catch {
    // Return clean empty state if corrupted
  }
  return buildEmptyHqState();
}

export function loadHqStateFromStorage(): HqState {
  if (typeof window === 'undefined') return buildEmptyHqState();
  try {
    return deserializeHqState(window.localStorage.getItem(HQ_STORAGE_KEY));
  } catch {
    return buildEmptyHqState();
  }
}

export function saveHqStateToStorage(state: HqState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HQ_STORAGE_KEY, serializeHqState(state));
  } catch {
    // Ignore storage quota errors safely
  }
}
