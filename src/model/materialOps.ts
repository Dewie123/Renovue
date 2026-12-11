// Material library operations: where a material is used, deleting it safely, duplicating it.
import type { Draft } from 'immer';
import type { Material, Project } from './types';
import { DEFAULT_SURFACES } from './presets';
import { newId, useProject } from './store';

/** Built-in fallbacks the renderer relies on when a surface has no assignment. */
export const PROTECTED_MATERIALS = new Set<string>(Object.values(DEFAULT_SURFACES));

export interface MaterialUse { where: string }

/** Every place a material is referenced, described for the user. */
export function materialUsage(p: Project, id: string): MaterialUse[] {
  const out: MaterialUse[] = [];
  const surfaceCount = new Map<string, number>();
  for (const s of p.schemes) {
    for (const v of Object.values(s.surfaces)) if (v === id) surfaceCount.set(s.name, (surfaceCount.get(s.name) ?? 0) + 1);
  }
  for (const [scheme, n] of surfaceCount) out.push({ where: `${n} surface${n > 1 ? 's' : ''} in scheme “${scheme}”` });
  for (const r of Object.values(p.rooms)) if (r.skirting?.materialId === id) out.push({ where: `${r.name} skirting` });
  for (const c of Object.values(p.ceilings)) if (c.materialId === id) out.push({ where: `${p.rooms[c.roomId]?.name ?? 'room'} false ceiling` });
  for (const f of Object.values(p.features)) if (f.materialId === id || f.backMaterialId === id) out.push({ where: f.label || `${f.kind} wall feature` });
  for (const t of Object.values(p.treatments)) if (t.materialId === id || t.sheerMaterialId === id) out.push({ where: `${t.kind} curtain / blind` });
  for (const o of Object.values(p.openings)) if (o.frameMaterialId === id || o.leafMaterialId === id) out.push({ where: `${o.kind} frame / leaf` });
  for (const b of Object.values(p.builtins ?? {})) if (Object.values(b.materials).includes(id)) out.push({ where: b.name || b.kind });
  return out;
}

/** The material that takes over required references: same category first, else any other. */
function replacementFor(p: Project | Draft<Project>, id: string): string | undefined {
  const gone = p.materials[id];
  const others = Object.values(p.materials).filter((m) => m.id !== id);
  return (others.find((m) => m.category === gone?.category) ?? others[0])?.id;
}

/**
 * Delete a material and repoint everything that used it. Scheme assignments and optional
 * references are cleared, so those surfaces fall back to their default finish. Required
 * references (skirting, ceilings, features, curtains) move to a material of the same category.
 * It is a single undo step.
 */
export function deleteMaterial(id: string) {
  if (PROTECTED_MATERIALS.has(id)) return false;
  useProject.getState().update('Delete material', (d) => {
    if (!d.materials[id]) return;
    const repl = replacementFor(d, id);
    for (const s of d.schemes) for (const [k, v] of Object.entries(s.surfaces)) if (v === id) delete s.surfaces[k];
    for (const r of Object.values(d.rooms)) if (r.skirting?.materialId === id && repl) r.skirting.materialId = repl;
    for (const c of Object.values(d.ceilings)) if (c.materialId === id && repl) c.materialId = repl;
    for (const f of Object.values(d.features)) {
      if (f.materialId === id && repl) f.materialId = repl;
      if (f.backMaterialId === id) delete f.backMaterialId;
    }
    for (const t of Object.values(d.treatments)) {
      if (t.materialId === id && repl) t.materialId = repl;
      if (t.sheerMaterialId === id && repl) t.sheerMaterialId = repl;
    }
    for (const o of Object.values(d.openings)) {
      if (o.frameMaterialId === id) delete o.frameMaterialId;
      if (o.leafMaterialId === id) delete o.leafMaterialId;
    }
    for (const b of Object.values(d.builtins ?? {})) for (const [slot, v] of Object.entries(b.materials)) if (v === id) delete b.materials[slot];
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
