// Version history (Edit → Version history): a permanent, append-only timeline of every change to
// the project, saved in the .reno file. Unlike the undo stack it never forgets: Ctrl+Z, Ctrl+Y and
// restoring an old version are themselves recorded as steps, so any state the project has been in
// stays reachable.
//
// Each step stores Immer patches both ways (redo: previous → next state, undo: next → previous).
// The state after step k is found by starting from the current project and applying the undo
// patches of every later step, newest first. Steps are grouped into "versions" for display: a burst
// of work, a session, or up to a version the user named.
import { applyPatches, type Patch } from 'immer';
import type { Project } from './types';

export interface TimelineEntry {
  id: string;
  label: string;
  /** Epoch ms. */
  at: number;
  /** One id per time the project was opened (or started), so versions break at sessions. */
  session: string;
  kind: 'edit' | 'undo' | 'redo' | 'restore';
  redo: Patch[];
  undo: Patch[];
}

/** What is saved in the .reno file next to project.json. */
export interface HistoryFile {
  version: 1;
  entries: TimelineEntry[];
  /** Version names, by the id of the version's last step. */
  names: Record<string, string>;
  /** Content hash of the saved project.json: the history belongs to exactly that state. */
  stateHash: string;
}

/** The state before the first recorded step. */
export const ORIGIN = 'origin';
/** A pause longer than this starts a new version. */
export const VERSION_GAP_MS = 10 * 60 * 1000;
/** Steps kept in the timeline; the oldest are dropped beyond this. */
export const MAX_ENTRIES = 4000;
/** Steps older than this are merged into one step per version when saving, to keep files small. */
export const COMPACT_AFTER_MS = 14 * 24 * 3600 * 1000;

export interface Version {
  /** Id of the version's last step (what preview and restore use). */
  id: string;
  name?: string;
  start: number;
  end: number;
  entries: TimelineEntry[];
}

/** Group steps into versions (oldest first). */
export function groupVersions(entries: TimelineEntry[], names: Record<string, string>): Version[] {
  const out: Version[] = [];
  let cur: TimelineEntry[] = [];
  const flush = () => {
    if (!cur.length) return;
    const last = cur[cur.length - 1];
    out.push({ id: last.id, name: names[last.id], start: cur[0].at, end: last.at, entries: cur });
    cur = [];
  };
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const prev = entries[i - 1];
    if (prev && (e.session !== prev.session || e.at - prev.at > VERSION_GAP_MS || names[prev.id] || e.kind === 'restore' || prev.kind === 'restore')) flush();
    cur.push(e);
  }
  flush();
  return out;
}

/** Index of a step (−1 for ORIGIN); throws for an unknown id. */
function indexOf(entries: TimelineEntry[], id: string): number {
  if (id === ORIGIN) return -1;
  const i = entries.findIndex((e) => e.id === id);
  if (i < 0) throw new Error(`Unknown history step ${id}`);
  return i;
}

/**
 * Patches that take the current project (the state after the last step) to the state after step
 * `id`, and the patches that come back again.
 */
export function pathTo(entries: TimelineEntry[], id: string): { forward: Patch[]; back: Patch[] } {
  const i = indexOf(entries, id);
  const forward: Patch[] = [];
  const back: Patch[] = [];
  for (let k = entries.length - 1; k > i; k--) forward.push(...entries[k].undo);
  for (let k = i + 1; k < entries.length; k++) back.push(...entries[k].redo);
  return { forward, back };
}

/** The project as it was right after step `id` (ORIGIN: before the first step). */
export function stateAt(current: Project, entries: TimelineEntry[], id: string): Project {
  const { forward } = pathTo(entries, id);
  return forward.length ? applyPatches(current, forward) : current;
}

/** Merge consecutive steps into one (same overall effect). */
export function mergeEntries(list: TimelineEntry[], label?: string): TimelineEntry {
  const last = list[list.length - 1];
  return {
    id: last.id, label: label ?? (list.length === 1 ? last.label : `${list.length} changes`), at: last.at, session: last.session,
    kind: list.some((e) => e.kind !== 'restore') ? 'edit' : 'restore',
    redo: list.flatMap((e) => e.redo),
    undo: [...list].reverse().flatMap((e) => e.undo),
  };
}

/**
 * Keep the timeline a sensible size for saving: drop the oldest steps beyond MAX_ENTRIES and merge
 * the steps of versions older than COMPACT_AFTER_MS into one step each. Version ids (last step id)
 * and their names are kept, so named versions survive.
 */
export function compact(entries: TimelineEntry[], names: Record<string, string>, now = Date.now()): TimelineEntry[] {
  const kept = entries.length > MAX_ENTRIES ? entries.slice(entries.length - MAX_ENTRIES) : entries;
  const out: TimelineEntry[] = [];
  for (const v of groupVersions(kept, names)) {
    if (v.entries.length > 1 && now - v.end > COMPACT_AFTER_MS) {
      const labels = [...new Set(v.entries.map((e) => e.label))];
      out.push(mergeEntries(v.entries, labels.length <= 2 ? labels.join(', ') : `${labels.slice(0, 2).join(', ')} and ${labels.length - 2} more`));
    } else out.push(...v.entries);
  }
  return out;
}

// ---- What changed (for highlighting a version's changes) -----------------------------------------

/** Ids touched by a set of steps, by collection; surface keys for finishes. */
export interface ChangeSet {
  walls: Set<string>;
  openings: Set<string>;
  rooms: Set<string>;
  builtins: Set<string>;
  lights: Set<string>;
  electrical: Set<string>;
  features: Set<string>;
  treatments: Set<string>;
  ceilings: Set<string>;
  /** Surface keys whose finish changed (wall:<id>:L, room:<id>:floor, builtin:<id>:<slot>...). */
  surfaces: Set<string>;
  /** Short descriptions of other changes (materials, presets, settings). */
  other: Set<string>;
  /** Things that were removed in these steps (counted per collection). */
  removed: Map<string, number>;
  /** A whole collection was replaced (e.g. switching preset): treat everything as changed. */
  everything: boolean;
}

const COLLECTIONS = ['walls', 'openings', 'rooms', 'builtins', 'lights', 'electrical', 'features', 'treatments', 'ceilings'] as const;
type Collection = (typeof COLLECTIONS)[number];
const OTHER_LABEL: Record<string, string> = {
  materials: 'materials', presets: 'presets', environment: 'lighting & exposure', schemes: 'schemes', views: 'views',
  name: 'project name', levels: 'levels', underlay: 'plan underlay', objects: 'objects', builtinTemplates: 'My carpentry', activeSchemeId: 'active scheme',
};

export function emptyChangeSet(): ChangeSet {
  return {
    walls: new Set(), openings: new Set(), rooms: new Set(), builtins: new Set(), lights: new Set(), electrical: new Set(),
    features: new Set(), treatments: new Set(), ceilings: new Set(), surfaces: new Set(), other: new Set(), removed: new Map(), everything: false,
  };
}

/** Collect what a list of steps changed, from their redo patch paths. */
export function changesOf(steps: TimelineEntry[]): ChangeSet {
  const c = emptyChangeSet();
  for (const s of steps) {
    for (const p of s.redo) {
      const [head, id, third, fourth] = p.path.map(String);
      if ((COLLECTIONS as readonly string[]).includes(head)) {
        if (id === undefined) { c.everything = true; continue; }
        c[head as Collection].add(id);
        if (p.op === 'remove' && p.path.length === 2) c.removed.set(head, (c.removed.get(head) ?? 0) + 1);
      } else if (head === 'schemes') {
        if (third === 'surfaces' && fourth !== undefined) c.surfaces.add(fourth);
        else if (third === 'surfaces' || id === undefined) c.everything = true;
        else c.other.add('schemes');
      } else if (head) {
        c.other.add(OTHER_LABEL[head] ?? head);
      }
    }
  }
  return c;
}

/** Is a 3D/plan item (by surface key or collection id) part of a change set? */
export function isChanged(c: ChangeSet, kind: string, id: string, key?: string): boolean {
  if (c.everything) return true;
  if (key && c.surfaces.has(key)) return true;
  switch (kind) {
    case 'wall': return c.walls.has(id) || c.surfaces.has(`wall:${id}:L`) || c.surfaces.has(`wall:${id}:R`);
    case 'opening': return c.openings.has(id);
    case 'room': return c.rooms.has(id) || c.surfaces.has(`room:${id}:floor`) || c.surfaces.has(`room:${id}:ceiling`);
    case 'builtin': return c.builtins.has(id) || [...c.surfaces].some((k) => k.startsWith(`builtin:${id}:`));
    case 'light': return c.lights.has(id);
    case 'electrical': return c.electrical.has(id);
    case 'feature': return c.features.has(id);
    case 'treatment': return c.treatments.has(id);
    case 'ceiling': return c.ceilings.has(id) || c.surfaces.has(`ceiling:${id}`);
    default: return false;
  }
}

/** One line summarising a change set ("2 walls, 1 built-in, kitchen floor finish..."). */
export function describeChanges(c: ChangeSet): string {
  if (c.everything) return 'Whole design changed';
  const parts: string[] = [];
  const n = (set: Set<string>, one: string, many = `${one}s`) => set.size && parts.push(`${set.size} ${set.size === 1 ? one : many}`);
  n(c.walls, 'wall');
  n(c.openings, 'door/window', 'doors/windows');
  n(c.rooms, 'room');
  n(c.builtins, 'built-in');
  n(c.lights, 'light');
  n(c.electrical, 'electrical point');
  n(c.features, 'wall feature');
  n(c.treatments, 'curtain/blind', 'curtains/blinds');
  n(c.ceilings, 'false ceiling');
  n(c.surfaces, 'finish', 'finishes');
  for (const o of c.other) parts.push(o);
  return parts.join(', ');
}
