// Design presets: store the current design, switch between stored designs to compare options.
// Every operation is one undo step; switching can be undone like any edit.
import { DesignPreset, Project } from './types';
import { newId, useProject } from './store';

/**
 * Project fields that are not part of a design: the file's own fields, and the camera settings
 * (exposure, tone mapping, white balance), which belong to the view. Switching presets keeps the
 * camera settings, so options are compared under the same exposure. Presets saved before this
 * still hold an `environment`; it is ignored.
 */
const NOT_DESIGN = ['name', 'presets', 'activePresetId', 'schema', 'units', 'environment'] as const;

/** A stored design without fields that are not part of a design (older presets may have them). */
function designPart(design: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...design };
  for (const k of NOT_DESIGN) delete copy[k];
  return copy;
}

/** A deep copy of the design part of a project. */
export function captureDesign(p: Project): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(p)) as Record<string, unknown>;
  for (const k of NOT_DESIGN) delete copy[k];
  return copy;
}

/** Stable comparison key for a design (key order independent). */
function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]]))
    : x));
}

/** The preset whose design is exactly the current one, if any. */
export function matchingPreset(p: Project): DesignPreset | undefined {
  const cur = canon(captureDesign(p));
  const active = p.presets.find((x) => x.id === p.activePresetId);
  if (active && canon(designPart(active.design)) === cur) return active;
  return p.presets.find((x) => canon(designPart(x.design)) === cur);
}

/** True when the design differs from the active preset (or no stored preset holds it). */
export function designUnstored(p: Project): boolean {
  return !matchingPreset(p);
}

export interface Capture { camera?: DesignPreset['camera']; thumbnail?: string }

export function savePreset(name: string, cap: Capture = {}): string {
  const id = newId('preset');
  const now = Date.now();
  useProject.getState().update(`Save preset “${name}”`, (d) => {
    d.presets.push({ id, name, createdAt: now, updatedAt: now, design: captureDesign(d as Project), ...cap });
    d.activePresetId = id;
  });
  return id;
}

/** Overwrite a preset with the current design. */
export function updatePreset(id: string, cap: Capture = {}) {
  useProject.getState().update('Update preset', (d) => {
    const pr = d.presets.find((x) => x.id === id);
    if (!pr) return;
    pr.design = captureDesign(d as Project);
    pr.updatedAt = Date.now();
    if (cap.camera) pr.camera = cap.camera;
    if (cap.thumbnail) pr.thumbnail = cap.thumbnail;
    d.activePresetId = id;
  });
}

/**
 * The project as it would be with a preset's design, under the current camera settings. Validated
 * (and filled with defaults for anything added since it was stored); throws if invalid. Does not
 * touch the store: the compare view renders presets side by side with this.
 */
export function presetProject(p: Project, pr: DesignPreset): Project {
  return Project.parse({ ...pr.design, environment: p.environment, name: p.name, schema: p.schema, units: p.units, presets: [], activePresetId: undefined });
}

/** Replace the current design with a preset's. Throws if the stored design is invalid. */
export function applyPreset(id: string) {
  const p = useProject.getState().project;
  const pr = p.presets.find((x) => x.id === id);
  if (!pr) return;
  // Validate before touching the project.
  const next = presetProject(p, pr);
  useProject.getState().update(`Switch to preset “${pr.name}”`, (d) => {
    const dd = d as unknown as Record<string, unknown>;
    for (const k of Object.keys(dd)) if (!(NOT_DESIGN as readonly string[]).includes(k)) delete dd[k];
    for (const [k, v] of Object.entries(next)) if (!(NOT_DESIGN as readonly string[]).includes(k)) dd[k] = v;
    d.activePresetId = id;
  });
}

export function renamePreset(id: string, name: string) {
  useProject.getState().update('Rename preset', (d) => {
    const pr = d.presets.find((x) => x.id === id);
    if (pr) pr.name = name;
  });
}

export function duplicatePreset(id: string): string | undefined {
  const pr = useProject.getState().project.presets.find((x) => x.id === id);
  if (!pr) return;
  const nid = newId('preset');
  useProject.getState().update('Duplicate preset', (d) => {
    const i = d.presets.findIndex((x) => x.id === id);
    d.presets.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(pr)), id: nid, name: `${pr.name} copy`, createdAt: Date.now(), updatedAt: Date.now() });
  });
  return nid;
}

export function deletePreset(id: string) {
  useProject.getState().update('Delete preset', (d) => {
    d.presets = d.presets.filter((x) => x.id !== id);
    if (d.activePresetId === id) d.activePresetId = undefined;
  });
}

export function movePreset(id: string, dir: -1 | 1) {
  useProject.getState().update('Reorder presets', (d) => {
    const i = d.presets.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= d.presets.length) return;
    [d.presets[i], d.presets[j]] = [d.presets[j], d.presets[i]];
  });
}

/** A name not yet used: "Option A", "Option B", … */
export function nextPresetName(p: Project): string {
  const used = new Set(p.presets.map((x) => x.name));
  for (let i = 0; i < 26; i++) {
    const n = `Option ${String.fromCharCode(65 + i)}`;
    if (!used.has(n)) return n;
  }
  return `Option ${p.presets.length + 1}`;
}
