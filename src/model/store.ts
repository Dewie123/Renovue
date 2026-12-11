// Project store: a single immutable document plus patch-based undo/redo.
import { create } from 'zustand';
import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import { nanoid } from 'nanoid';
import { Project } from './types';
import { sampleProject } from './sample';

enablePatches();

interface HistoryEntry { label: string; redo: Patch[]; undo: Patch[]; at: number }

interface ProjectState {
  project: Project;
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** Increments on every change; cheap signal for derived caches. */
  revision: number;
  dirty: boolean;
  filePath: string | null;
  /** Apply an edit as one undoable step. Consecutive edits with the same coalesceKey merge. */
  update: (label: string, recipe: (draft: Draft<Project>) => void, coalesceKey?: string) => void;
  undo: () => void;
  redo: () => void;
  load: (p: Project, filePath?: string | null) => void;
  markSaved: (filePath: string | null) => void;
}

const MAX_HISTORY = 500;
let lastCoalesce: { key: string; at: number } | null = null;

export const useProject = create<ProjectState>((set, get) => ({
  project: sampleProject(),
  past: [],
  future: [],
  revision: 0,
  dirty: false,
  filePath: null,
  update: (label, recipe, coalesceKey) => {
    const { project, past } = get();
    // Recipes only mutate the draft. Their return value is discarded: an arrow such as
    // (d) => Object.assign(d.x, p) returns the draft object, which Immer rejects as
    // "returned a new value and modified its draft". That silently broke the time-of-day slider.
    const [next, redo, undo] = produceWithPatches(project, (d: Draft<Project>) => { recipe(d); });
    if (redo.length === 0) return;
    const now = performance.now();
    const coalesce = coalesceKey && lastCoalesce && lastCoalesce.key === coalesceKey && now - lastCoalesce.at < 1500 && past.length > 0;
    let newPast: HistoryEntry[];
    if (coalesce) {
      const prev = past[past.length - 1];
      newPast = [...past.slice(0, -1), { label, redo: [...prev.redo, ...redo], undo: [...undo, ...prev.undo], at: now }];
    } else {
      newPast = [...past, { label, redo, undo, at: now }].slice(-MAX_HISTORY);
    }
    lastCoalesce = coalesceKey ? { key: coalesceKey, at: now } : null;
    set({ project: next, past: newPast, future: [], revision: get().revision + 1, dirty: true });
  },
  undo: () => {
    const { past, future, project } = get();
    const entry = past[past.length - 1];
    if (!entry) return;
    lastCoalesce = null;
    set({
      project: applyPatches(project, entry.undo), past: past.slice(0, -1), future: [entry, ...future],
      revision: get().revision + 1, dirty: true,
    });
  },
  redo: () => {
    const { past, future, project } = get();
    const entry = future[0];
    if (!entry) return;
    lastCoalesce = null;
    set({
      project: applyPatches(project, entry.redo), past: [...past, entry], future: future.slice(1),
      revision: get().revision + 1, dirty: true,
    });
  },
  load: (p, filePath = null) => {
    lastCoalesce = null;
    set({ project: p, past: [], future: [], revision: get().revision + 1, dirty: false, filePath });
  },
  markSaved: (filePath) => set({ dirty: false, filePath }),
}));

export const newId = (prefix: string) => `${prefix}-${nanoid(8)}`;

/** Parse and validate a project file, migrating older schema versions when needed. */
export function parseProject(json: string): Project {
  const raw = JSON.parse(json);
  return Project.parse(raw);
}

export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 1);
}

/** Resolve which material a surface uses in the active scheme (undefined = context default). */
export function surfaceMaterialId(p: Project, key: string): string | undefined {
  const scheme = p.schemes.find((s) => s.id === p.activeSchemeId) ?? p.schemes[0];
  return scheme.surfaces[key];
}
