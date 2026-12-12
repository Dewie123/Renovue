// The workspace model: a project file (.reno) is a workspace holding one or more presets
// ("Option A", "Option B", …). Each preset is a complete, independent design: its own walls,
// doors, rooms, finishes, carpentry and lights. You always work inside one of them, like a tab:
// edits go straight into it, switching keeps them, and File > Save writes every preset.
//
// Storage: the active preset's design is the project's top-level fields (what every editor and
// renderer reads). Its own `design` copy is the snapshot from when it was opened: the baseline
// against which layout changes are offered to the other presets. The file always gets the live
// design (syncActive), so nothing is ever lost.
//
// Pure functions only (no store), so the loader, the file writer and the tests can all use them.
import { Project, type DesignPreset } from './types';
import { nanoid } from 'nanoid';

/**
 * Project fields that are not part of a design: the file's own fields, and the camera settings
 * (exposure, tone mapping, white balance), which belong to the view. Switching presets keeps the
 * camera settings, so options are compared under the same exposure. Presets saved before this
 * still hold an `environment`; it is ignored.
 */
export const NOT_DESIGN = ['name', 'presets', 'photos', 'references', 'activePresetId', 'schema', 'units', 'environment'] as const;

/** A stored design without fields that are not part of a design (older presets may have them). */
export function designPart(design: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...design };
  for (const k of NOT_DESIGN) delete copy[k];
  return copy;
}

/** A deep copy of the design part of a project. */
export function captureDesign(p: Project): Record<string, unknown> {
  // The presets, photos and reference pictures are dropped before copying: they are large, and not part of a design.
  const part = { ...p } as Record<string, unknown>;
  for (const k of NOT_DESIGN) delete part[k];
  return JSON.parse(JSON.stringify(part)) as Record<string, unknown>;
}

/** Stable comparison key for a design (key order independent). */
export function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]]))
    : x));
}

/** A name not yet used: "Option A", "Option B", … */
export function nextPresetName(p: Pick<Project, 'presets'>, extra: string[] = []): string {
  const used = new Set([...p.presets.map((x) => x.name), ...extra]);
  for (let i = 0; i < 26; i++) {
    const n = `Option ${String.fromCharCode(65 + i)}`;
    if (!used.has(n)) return n;
  }
  return `Option ${p.presets.length + 1}`;
}

/** The preset being worked on. Every normalised project has one. */
export function activePreset(p: Project): DesignPreset | undefined {
  return p.presets.find((x) => x.id === p.activePresetId);
}

/** The design held by a preset: the live design for the active one, its stored copy otherwise. */
export function presetDesign(p: Project, pr: DesignPreset): Record<string, unknown> {
  return pr.id === p.activePresetId ? captureDesign(p) : designPart(pr.design);
}

/**
 * Make sure the project is a workspace with an active preset, without losing anything:
 * - no presets (a new project, or a file from before presets): the design becomes "Option A";
 * - no (valid) active preset: the preset that holds exactly this design becomes active, or the
 *   design is kept as a new preset;
 * - the active preset's stored copy differs from the design (a file saved by an older version,
 *   whose working copy was never stored): the stored copy stays as it was, and the design becomes
 *   a new preset "… (unsaved changes)", which is opened.
 * Returns the same object when nothing needed doing.
 */
export function ensureActivePreset(p: Project): Project {
  const now = Date.now();
  const make = (name: string): DesignPreset => ({ id: `preset-${nanoid(8)}`, name, createdAt: now, updatedAt: now, design: captureDesign(p) });
  if (p.presets.length === 0) {
    const pr = make('Option A');
    return { ...p, presets: [pr], activePresetId: pr.id };
  }
  const cur = canon(captureDesign(p));
  const active = activePreset(p);
  // A design stored by an older version lacks whatever has been added since (daylight, skirting
  // profiles, ...). The project itself has those filled in with their defaults by now, so the
  // stored copy is read the same way before the two are compared; otherwise every older file
  // would open with a spurious "(unsaved changes)" preset.
  const holds = (x: DesignPreset) => canon(designPart(x.design)) === cur || asReadToday(p, x.design) === cur;
  if (active && holds(active)) return p;
  const match = p.presets.find(holds);
  if (match) return { ...p, activePresetId: match.id };
  const name = active ? `${active.name} (unsaved changes)` : nextPresetName(p);
  const pr = make(name);
  const i = active ? p.presets.indexOf(active) + 1 : p.presets.length;
  return { ...p, presets: [...p.presets.slice(0, i), pr, ...p.presets.slice(i)], activePresetId: pr.id };
}

/** A stored design upgraded and filled with today's defaults, as a comparison key; null if it cannot be read. */
function asReadToday(p: Project, design: Record<string, unknown>): string | null {
  try {
    return canon(captureDesign(Project.parse({ ...designPart(design), environment: p.environment, name: p.name, schema: p.schema, units: p.units, presets: [] })));
  } catch {
    return null;
  }
}

/** The project as it is saved: the active preset holds the live design. */
export function syncActive(p: Project): Project {
  const active = activePreset(p);
  if (!active) return p;
  return { ...p, presets: p.presets.map((x) => (x === active ? { ...x, design: captureDesign(p) } : x)) };
}

// ---- Layout changes offered to the other presets ----------------------------------------------

/** The plan's layout: what "Also apply to other options" copies. Finishes and fittings are not. */
export const LAYOUT = ['walls', 'openings', 'rooms'] as const;
export type LayoutColl = (typeof LAYOUT)[number];
export interface LayoutChange { coll: LayoutColl; id: string }

const itemOf = (design: Record<string, unknown>, coll: LayoutColl, id: string) =>
  (design[coll] as Record<string, unknown> | undefined)?.[id];
const same = (a: unknown, b: unknown) => (a === undefined || b === undefined ? a === b : canon(a) === canon(b));

/**
 * Walls, doors / windows and rooms changed in the active preset since it was opened, and not yet
 * the same in every other preset. Empty with a single preset.
 */
export function pendingLayoutChanges(p: Project): LayoutChange[] {
  const active = activePreset(p);
  const others = p.presets.filter((x) => x !== active);
  if (!active || !others.length) return [];
  const base = active.design;
  const out: LayoutChange[] = [];
  for (const coll of LAYOUT) {
    const live = p[coll] as Record<string, unknown>;
    const ids = new Set([...Object.keys(live), ...Object.keys((base[coll] as Record<string, unknown>) ?? {})]);
    for (const id of ids) {
      const now = live[id];
      if (same(now, itemOf(base, coll, id))) continue;
      if (others.every((o) => same(now, itemOf(o.design, coll, id)))) continue;
      out.push({ coll, id });
    }
  }
  return out;
}

/** "2 walls, 1 door or window" */
export function describeLayoutChanges(ch: LayoutChange[]): string {
  const n = (c: LayoutColl) => ch.filter((x) => x.coll === c).length;
  const parts: string[] = [];
  const w = n('walls'), o = n('openings'), r = n('rooms');
  if (w) parts.push(`${w} wall${w === 1 ? '' : 's'}`);
  if (o) parts.push(`${o} door${o === 1 ? '' : 's'} / window${o === 1 ? '' : 's'}`);
  if (r) parts.push(`${r} room${r === 1 ? '' : 's'}`);
  return parts.join(', ');
}

/**
 * Copy layout changes from the live design into another preset's stored design (mutates `design`).
 * A door or window brings its wall along when that preset doesn't have it; removing a wall also
 * removes the doors and windows on it there.
 */
export function copyLayoutInto(p: Project, design: Record<string, unknown>, changes: LayoutChange[]) {
  const coll = (c: LayoutColl) => ((design[c] ??= {}) as Record<string, unknown>);
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  for (const { coll: c, id } of changes) {
    const live = (p[c] as Record<string, unknown>)[id];
    if (live === undefined) {
      delete coll(c)[id];
      if (c === 'walls') {
        const ops = coll('openings') as Record<string, { wallId?: string }>;
        for (const [oid, o] of Object.entries(ops)) if (o?.wallId === id) delete ops[oid];
      }
    } else {
      coll(c)[id] = clone(live);
      if (c === 'openings') {
        const wallId = (live as { wallId: string }).wallId;
        if (!coll('walls')[wallId] && p.walls[wallId]) coll('walls')[wallId] = clone(p.walls[wallId]);
      }
    }
  }
}
