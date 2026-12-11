// Material library operations: where a material is used, deleting it, duplicating it.
import type { Material, Project } from './types';
import { DEFAULT_SURFACES } from './presets';
import { newId, useProject } from './store';
import { catalogueEntry, slotDefault } from './builtins';

export interface MaterialUse { where: string }

/** What each app default finish is used for when a surface has no finish chosen. */
const DEFAULT_ROLES: Record<keyof typeof DEFAULT_SURFACES, string> = {
  wall: 'Walls with no finish chosen (default wall paint)',
  ceiling: 'Ceilings with no finish chosen (default ceiling paint)',
  floor: 'Floors with no finish chosen (default floor)',
  wetFloor: 'Bathroom / kitchen floors with no finish chosen',
  wetWall: 'Bathroom walls with no finish chosen',
  frame: 'Door and window frames (default)',
  doorLeaf: 'Door leaves (default)',
};

/** Built-in finish slots whose material is `id` because nothing overrides the catalogue default. */
function builtinDefaultUses(p: Project, id: string): { bid: string; slot: string; label: string }[] {
  const out: { bid: string; slot: string; label: string }[] = [];
  const scheme = p.schemes.find((x) => x.id === p.activeSchemeId) ?? p.schemes[0];
  for (const b of Object.values(p.builtins ?? {})) {
    const entry = catalogueEntry(b.kind);
    for (const sd of entry.slots) {
      if (b.materials[sd.slot] !== undefined || scheme?.surfaces[`builtin:${b.id}:${sd.slot}`] !== undefined) continue;
      if (slotDefault(b, sd.slot) === id) out.push({ bid: b.id, slot: sd.slot, label: `${b.name || entry.label} · ${sd.label}` });
    }
  }
  return out;
}

/** Every place a material is used, explicitly or as a default, described for the user. */
export function materialUsage(p: Project, id: string): MaterialUse[] {
  const out: MaterialUse[] = [];
  const surfaceCount = new Map<string, number>();
  for (const s of p.schemes) {
    for (const v of Object.values(s.surfaces)) if (v === id) surfaceCount.set(s.name, (surfaceCount.get(s.name) ?? 0) + 1);
  }
  for (const [scheme, n] of surfaceCount) out.push({ where: `${n} surface${n > 1 ? 's' : ''} in scheme “${scheme}”` });
  for (const [role, mid] of Object.entries(DEFAULT_SURFACES)) if (mid === id) out.push({ where: DEFAULT_ROLES[role as keyof typeof DEFAULT_SURFACES] });
  for (const r of Object.values(p.rooms)) if (r.skirting?.materialId === id) out.push({ where: `${r.name} skirting` });
  for (const c of Object.values(p.ceilings)) if (c.materialId === id) out.push({ where: `${p.rooms[c.roomId]?.name ?? 'Room'} false ceiling` });
  for (const f of Object.values(p.features)) if (f.materialId === id || f.backMaterialId === id) out.push({ where: f.label || `${f.kind} wall feature` });
  for (const t of Object.values(p.treatments)) if (t.materialId === id || t.sheerMaterialId === id) out.push({ where: `${t.kind} curtain / blind` });
  for (const o of Object.values(p.openings)) if (o.frameMaterialId === id || o.leafMaterialId === id) out.push({ where: `${o.kind} frame / leaf` });
  for (const b of Object.values(p.builtins ?? {})) {
    for (const [slot, v] of Object.entries(b.materials)) if (v === id) out.push({ where: `${b.name || catalogueEntry(b.kind).label} · ${catalogueEntry(b.kind).slots.find((x) => x.slot === slot)?.label ?? slot}` });
  }
  for (const u of builtinDefaultUses(p, id)) out.push({ where: u.label });
  return out;
}

/**
 * Delete a material from the library and take it off every surface it is on, in 2D and 3D.
 * Nothing is substituted: those surfaces are left with no finish (rendered bare grey, '' in the
 * data) until the user picks a new one. Surfaces that used it as an app default go bare too,
 * because the renderer no longer finds it. One undo step restores everything.
 */
export function deleteMaterial(id: string) {
  const before = useProject.getState().project;
  if (!before.materials[id]) return false;
  const implicit = builtinDefaultUses(before, id);
  useProject.getState().update('Delete material', (d) => {
    for (const s of d.schemes) for (const [k, v] of Object.entries(s.surfaces)) if (v === id) s.surfaces[k] = '';
    for (const r of Object.values(d.rooms)) if (r.skirting?.materialId === id) r.skirting.materialId = '';
    for (const c of Object.values(d.ceilings)) if (c.materialId === id) c.materialId = '';
    for (const f of Object.values(d.features)) {
      if (f.materialId === id) f.materialId = '';
      if (f.backMaterialId === id) f.backMaterialId = '';
    }
    for (const t of Object.values(d.treatments)) {
      if (t.materialId === id) t.materialId = '';
      if (t.sheerMaterialId === id) t.sheerMaterialId = '';
    }
    for (const o of Object.values(d.openings)) {
      if (o.frameMaterialId === id) o.frameMaterialId = '';
      if (o.leafMaterialId === id) o.leafMaterialId = '';
    }
    for (const b of Object.values(d.builtins ?? {})) for (const [slot, v] of Object.entries(b.materials)) if (v === id) b.materials[slot] = '';
    // Built-in parts on their catalogue default: pin them to 'no finish' (the catalogue would
    // otherwise keep supplying the deleted material).
    for (const u of implicit) { const b = d.builtins?.[u.bid]; if (b) b.materials[u.slot] = ''; }
    delete d.materials[id];
  });
  return true;
}

/** Copy a material (e.g. to make a variant of a tile in another colour). Returns the new id. */
export function duplicateMaterial(id: string): string | null {
  const src = useProject.getState().project.materials[id];
  if (!src) return null;
  const copy: Material = { ...structuredClone(src), id: newId('mat'), name: `${src.name} copy` };
  useProject.getState().update('Duplicate material', (d) => { d.materials[copy.id] = copy; });
  return copy.id;
}

/**
 * Surface key a material dropped on a built-in should go to: the first finish slot that
 * accepts the material's category, preferring the fronts (what you see most).
 */
export const SLOT_PREFERENCE = ['front', 'top', 'carcass', 'ceramic', 'glass', 'sink', 'tap', 'handle', 'plinth'];
