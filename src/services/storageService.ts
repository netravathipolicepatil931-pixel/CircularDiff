import { SEED_DATA } from '../data/seedData';
import { MvpDataState } from '../types';

const STORAGE_KEY = 'circulardiff_final_mvp_v1';

export const storageService = {
  loadState(): MvpDataState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = structuredClone(SEED_DATA);
        this.saveState(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw) as Partial<MvpDataState>;
      return {
        departments: parsed.departments ?? structuredClone(SEED_DATA.departments),
        programmes: parsed.programmes ?? structuredClone(SEED_DATA.programmes),
        circulars: parsed.circulars ?? structuredClone(SEED_DATA.circulars),
        conflicts: parsed.conflicts ?? structuredClone(SEED_DATA.conflicts),
        tasks: parsed.tasks ?? structuredClone(SEED_DATA.tasks),
        bookmarks: parsed.bookmarks ?? structuredClone(SEED_DATA.bookmarks),
        notifications: parsed.notifications ?? structuredClone(SEED_DATA.notifications),
        feedback: parsed.feedback ?? structuredClone(SEED_DATA.feedback),
        auditLogs: parsed.auditLogs ?? structuredClone(SEED_DATA.auditLogs),
        readCircularIds: parsed.readCircularIds ?? structuredClone(SEED_DATA.readCircularIds),
        assistantMessages:
          parsed.assistantMessages ?? structuredClone(SEED_DATA.assistantMessages),
      };
    } catch {
      return structuredClone(SEED_DATA);
    }
  },

  saveState(state: MvpDataState): void {
    try {
      // Strip transient object blob URLs before serializing to localStorage
      const sanitized: MvpDataState = {
        ...state,
        circulars: state.circulars.map((c) => ({
          ...c,
          versions: c.versions.map((v) => ({
            ...v,
            fileBlobUrl: undefined,
          })),
        })),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  },

  resetState(): MvpDataState {
    const fresh = structuredClone(SEED_DATA);
    this.saveState(fresh);
    return fresh;
  },
};
