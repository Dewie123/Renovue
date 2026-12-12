// Presets: the independent designs in a workspace (see workspace.ts). You always work inside one;
// switching stores the one you leave and opens the other. Every operation is one undo step.
import { DesignPreset, Project } from './types';
import { newId, useProject } from './store';
import {
  NOT_DESIGN, activePreset, captureDesign, copyLayoutInto, designPart, nextPresetName, presetDesign, type LayoutChange,
} from './workspace';

export { nextPresetName } from './workspace';

export interface Capture { camera?: DesignPreset['camera']; thumbnail?: string }

/** Write the live design (and the view it was left at) into the active preset. Draft-level helper. */
function storeActive(d: Project, cap: Capture) {
  const active = d.presets.find((x) => x.id === d.activePresetId);
  if (!active) return;
  active.design = captureDesign(d);
  if (cap.camera) active.camera = cap.camera;
  if (cap.thumbnail) active.thumbnail = cap.thumbnail;
}

/** Replace the draft's design with `design`. Draft-level helper. */
function loadDesign(d: Project, design: Record<string, unknown>) {
  const next = Project.parse({ ...designPart(design), environment: d.environment, name: d.name, schema: d.schema, units: d.units, presets: [] });
  const dd = d as unknown as Record<string, unknown>;
  const keep: readonly string[] = NOT_DESIGN;
  for (const k of Object.keys(dd)) if (!keep.includes(k)) delete dd[k];
  for (const [k, v] of Object.entries(next)) if (!keep.includes(k)) dd[k] = v;
}

/**
 * The project as it would be with a preset's design, under the current camera settings. Validated
 * (and filled with defaults for anything added since it was stored); throws if invalid. Does not
 * touch the store: the compare view renders presets side by side with this. The active preset
 * gives the design as it is now.
 */
export function presetProject(p: Project, pr: DesignPreset): Project {
  return Project.parse({ ...presetDesign(p, pr), environment: p.environment, name: p.name, schema: p.schema, units: p.units, presets: [], activePresetId: undefined });
}

/**
 * Open a preset: the one being left keeps its design (and its camera and picture, when given), and
 * the other's design is loaded. Throws if the stored design is invalid; nothing changes then.
 */
export function openPreset(id: string, leaving: Capture = {}) {
  const p = useProject.getState().project;
  const pr = p.presets.find((x) => x.id === id);
  if (!pr || id === p.activePresetId) return;
  presetProject(p, pr); // validate before touching the project
  useProject.getState().update(`Switch to “${pr.name}”`, (d) => {
    storeActive(d as Project, leaving);
    loadDesign(d as Project, pr.design);
    d.activePresetId = id;
  });
  useProject.getState().repairWalls(); // an option stored before walls were kept clean (wallGraph.ts)
}

/** A new preset that starts as a copy of the current one, and open it. Returns its id. */
export function newPreset(name?: string, leaving: Capture = {}): string {
  const id = newId('preset');
  const now = Date.now();
  useProject.getState().update(`New option “${name ?? ''}”`, (d) => {
    storeActive(d as Project, leaving);
    const n = name?.trim() || nextPresetName(d as Project);
    const i = d.presets.findIndex((x) => x.id === d.activePresetId);
    d.presets.splice(i + 1, 0, { id, name: n, createdAt: now, updatedAt: now, design: captureDesign(d as Project), camera: leaving.camera, thumbnail: leaving.thumbnail });
    d.activePresetId = id;
  });
  return id;
}

export function renamePreset(id: string, name: string) {
  useProject.getState().update('Rename option', (d) => {
    const pr = d.presets.find((x) => x.id === id);
    if (pr) pr.name = name;
  });
}

/** A copy of a preset, placed after it (not opened). */
export function duplicatePreset(id: string): string | undefined {
  const p = useProject.getState().project;
  const pr = p.presets.find((x) => x.id === id);
  if (!pr) return;
  const design = presetDesign(p, pr);
  const nid = newId('preset');
  const used = p.presets.map((x) => x.name);
  let name = `${pr.name} copy`;
  for (let k = 2; used.includes(name); k++) name = `${pr.name} copy ${k}`;
  useProject.getState().update('Duplicate option', (d) => {
    const i = d.presets.findIndex((x) => x.id === id);
    d.presets.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(pr)), design, id: nid, name, createdAt: Date.now(), updatedAt: Date.now() });
  });
  return nid;
}

/** Delete a preset. The last one can't be deleted; deleting the open one opens its neighbour. */
export function deletePreset(id: string): boolean {
  const p = useProject.getState().project;
  const i = p.presets.findIndex((x) => x.id === id);
  if (i < 0 || p.presets.length < 2) return false;
  const next = p.presets[i + 1] ?? p.presets[i - 1];
  if (id === p.activePresetId) presetProject(p, next); // validate first
  useProject.getState().update('Delete option', (d) => {
    if (id === d.activePresetId) {
      loadDesign(d as Project, next.design);
      d.activePresetId = next.id;
    }
    d.presets = d.presets.filter((x) => x.id !== id);
  });
  return true;
}

export function movePreset(id: string, dir: -1 | 1) {
  useProject.getState().update('Reorder options', (d) => {
    const i = d.presets.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= d.presets.length) return;
    [d.presets[i], d.presets[j]] = [d.presets[j], d.presets[i]];
  });
}

/** Refresh the picture and camera of the open preset (shown on its card). */
export function setPresetView(cap: Capture) {
  useProject.getState().update('Update option picture', (d) => {
    const pr = d.presets.find((x) => x.id === d.activePresetId);
    if (!pr) return;
    if (cap.camera) pr.camera = cap.camera;
    if (cap.thumbnail) pr.thumbnail = cap.thumbnail;
  });
}

/** Copy layout changes made in the open preset into the chosen other presets. */
export function applyLayoutToPresets(changes: LayoutChange[], ids: string[]) {
  const p = useProject.getState().project;
  if (!changes.length || !ids.length) return;
  const names = p.presets.filter((x) => ids.includes(x.id)).map((x) => x.name);
  useProject.getState().update(`Copy layout change to ${names.join(', ')}`, (d) => {
    for (const pr of d.presets) {
      if (!ids.includes(pr.id) || pr.id === d.activePresetId) continue;
      copyLayoutInto(p, pr.design as Record<string, unknown>, changes);
      pr.updatedAt = Date.now();
    }
  });
}

/** Keep layout changes in the open preset only: stop offering them to the others. */
export function keepLayoutHere(changes: LayoutChange[]) {
  const p = useProject.getState().project;
  const active = activePreset(p);
  if (!active || !changes.length) return;
  useProject.getState().update(`Keep layout change in “${active.name}” only`, (d) => {
    const pr = d.presets.find((x) => x.id === d.activePresetId);
    if (pr) copyLayoutInto(p, pr.design as Record<string, unknown>, changes);
  });
}
