// Project store: a single immutable document plus patch-based undo/redo, and the permanent
// version-history timeline (see history.ts) with preview and restore.
import { create } from 'zustand';
import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import { nanoid } from 'nanoid';
import { Project } from './types';
import { sampleHomes } from './samples';
import { MAX_ENTRIES, ORIGIN, pathTo, stateAt, type TimelineEntry } from './history';
import { captureDesign, ensureActivePreset } from './workspace';
import { tidyAllWalls } from './wallGraph';

enablePatches();

interface HistoryEntry { label: string; redo: Patch[]; undo: Patch[]; at: number }

/** Viewing an older version: the project shown is that version; `current` is kept to come back to. */
export interface HistoryPreview { id: string; current: Project }

interface ProjectState {
  project: Project;
  /** Version history: every change ever made (saved in the file). */
  timeline: TimelineEntry[];
  /** Version names, by the id of the version's last step. */
  versionNames: Record<string, string>;
  /** Set while an older version is being previewed; edits are paused until it ends. */
  preview: HistoryPreview | null;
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
  load: (p: Project, filePath?: string | null, history?: { entries: TimelineEntry[]; names: Record<string, string> }) => void;
  markSaved: (filePath: string | null) => void;
  /** Show the project as it was after step `id` (ORIGIN = before the first step); null returns to now. */
  previewVersion: (id: string | null) => void;
  /** Make the state after step `id` the current design, as a new undoable step (nothing is lost). */
  restoreVersion: (id: string, label: string) => void;
  nameVersion: (id: string, name: string) => void;
  /**
   * Mend walls drawn on top of each other or across each other (plans made before wallGraph.ts
   * kept them clean): such walls left rooms without a floor and covered doors and windows. Done as
   * an ordinary undoable step, so the version history stays true. Returns whether anything was mended.
   */
  repairWalls: () => boolean;
}

/** Called when an edit is attempted during a preview (the UI shows a hint). */
export const historyHooks: { onBlockedEdit: () => void; /** Walls were mended on opening (see repairWalls). */ onRepair: () => void } = {
  onBlockedEdit: () => undefined, onRepair: () => undefined,
};

/** A new session id each time a project is opened or started: versions break between sessions. */
const newSession = () => nanoid(6);
let session = newSession();

/** Append a step to the timeline (merging into the last one when `merge`). */
function appendStep(timeline: TimelineEntry[], step: Omit<TimelineEntry, 'id' | 'at' | 'session'>, merge: boolean): TimelineEntry[] {
  const at = Date.now();
  const last = timeline[timeline.length - 1];
  if (merge && last && last.session === session) {
    return [...timeline.slice(0, -1), { ...last, label: step.label, at, redo: [...last.redo, ...step.redo], undo: [...step.undo, ...last.undo] }];
  }
  const next = [...timeline, { ...step, id: nanoid(10), at, session }];
  return next.length > MAX_ENTRIES ? next.slice(next.length - MAX_ENTRIES) : next;
}

const MAX_HISTORY = 500;
export const REPAIR_LABEL = 'Repair overlapping walls';
let lastCoalesce: { key: string; at: number } | null = null;

export const useProject = create<ProjectState>((set, get) => ({
  project: ensureActivePreset(sampleHomes()),
  timeline: [],
  versionNames: {},
  preview: null,
  past: [],
  future: [],
  revision: 0,
  dirty: false,
  filePath: null,
  update: (label, recipe, coalesceKey) => {
    const { project, past, preview } = get();
    if (preview) { historyHooks.onBlockedEdit(); return; }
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
    const timeline = appendStep(get().timeline, { label, kind: 'edit', redo, undo }, !!coalesce);
    set({ project: next, past: newPast, future: [], timeline, revision: get().revision + 1, dirty: true });
  },
  undo: () => {
    const { past, future, project, preview } = get();
    if (preview) { historyHooks.onBlockedEdit(); return; }
    const entry = past[past.length - 1];
    if (!entry) return;
    lastCoalesce = null;
    const timeline = appendStep(get().timeline, { label: `Undo: ${entry.label}`, kind: 'undo', redo: entry.undo, undo: entry.redo }, false);
    set({
      project: applyPatches(project, entry.undo), past: past.slice(0, -1), future: [entry, ...future], timeline,
      revision: get().revision + 1, dirty: true,
    });
  },
  redo: () => {
    const { past, future, project, preview } = get();
    if (preview) { historyHooks.onBlockedEdit(); return; }
    const entry = future[0];
    if (!entry) return;
    lastCoalesce = null;
    const timeline = appendStep(get().timeline, { label: `Redo: ${entry.label}`, kind: 'redo', redo: entry.redo, undo: entry.undo }, false);
    set({
      project: applyPatches(project, entry.redo), past: [...past, entry], future: future.slice(1), timeline,
      revision: get().revision + 1, dirty: true,
    });
  },
  load: (p, filePath = null, history) => {
    lastCoalesce = null;
    session = newSession();
    // A workspace always has an open preset (workspace.ts).
    set({
      project: ensureActivePreset(p), past: [], future: [], revision: get().revision + 1, dirty: false, filePath,
      timeline: history?.entries ?? [], versionNames: history?.names ?? {}, preview: null,
    });
    get().repairWalls();
  },
  markSaved: (filePath) => set({ dirty: false, filePath }),
  previewVersion: (id) => {
    const { preview, timeline } = get();
    const current = preview?.current ?? get().project;
    const last = timeline[timeline.length - 1];
    if (id === null || (last && id === last.id) || (!last && id === ORIGIN)) {
      if (preview) set({ project: current, preview: null, revision: get().revision + 1 });
      return;
    }
    set({ project: stateAt(current, timeline, id), preview: { id, current }, revision: get().revision + 1 });
  },
  restoreVersion: (id, label) => {
    const { preview, timeline, past } = get();
    const current = preview?.current ?? get().project;
    const { forward, back } = pathTo(timeline, id);
    lastCoalesce = null;
    if (!forward.length) { if (preview) set({ project: current, preview: null, revision: get().revision + 1 }); return; }
    const next = applyPatches(current, forward);
    const nextTimeline = appendStep(timeline, { label, kind: 'restore', redo: forward, undo: back }, false);
    set({
      project: next, preview: null, timeline: nextTimeline,
      past: [...past, { label, redo: forward, undo: back, at: performance.now() }].slice(-MAX_HISTORY), future: [],
      revision: get().revision + 1, dirty: true,
    });
  },
  repairWalls: () => {
    const before = get().past.length;
    get().update(REPAIR_LABEL, (d) => {
      if (!tidyAllWalls(d)) return;
      // The mended plan is this option's starting point: it is not a layout change to offer to the others.
      const active = d.presets.find((x) => x.id === d.activePresetId);
      if (active) active.design = captureDesign(d as Project);
    });
    lastCoalesce = null;
    const mended = get().past.length > before;
    if (mended) historyHooks.onRepair();
    return mended;
  },
  nameVersion: (id, name) => {
    const names = { ...get().versionNames };
    if (name.trim()) names[id] = name.trim();
    else delete names[id];
    set({ versionNames: names, dirty: true });
  },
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

/** Resolve which material a surface uses (undefined = context default). */
export function surfaceMaterialId(p: Project, key: string): string | undefined {
  return p.surfaces[key];
}
