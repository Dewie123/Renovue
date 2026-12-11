// Upgrades for data saved by older versions of Renovue. Pure functions on plain JSON, so the
// Project schema, the file loader and the version-history loader can all share them.
//
// Schema 3 removed "schemes". Before, finishes lived in `schemes[].surfaces` with an
// `activeSchemeId`; a scheme was a second, weaker way of keeping design options next to presets.
// Now the project has one `surfaces` map (surface key -> material id) and presets are the only
// way to keep options. Opening an old project:
//   - the active scheme's finishes become `surfaces`;
//   - every other scheme becomes a preset (the whole design with that scheme's finishes), so no
//     option the user made is lost; if the project had no presets, the active scheme gets one too,
//     so the user can switch back to it;
//   - designs stored in presets are converted the same way (their active scheme only).
import type { Patch } from 'immer';
import { LIBRARY_ADDITIONS, MATERIAL_LIBRARY } from './presets';

type Json = Record<string, unknown>;
interface LegacyScheme { id: string; name: string; surfaces: Record<string, string> }

const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** Does this object (a project or a stored design) still use schemes? */
export function hasSchemes(v: unknown): v is Json & { schemes: LegacyScheme[] } {
  return isObj(v) && Array.isArray(v.schemes);
}

/** Index of the active scheme in a legacy object (0 when the id is missing or unknown). */
export function activeSchemeIndex(v: Json & { schemes: LegacyScheme[] }): number {
  const i = v.schemes.findIndex((s) => s?.id === v.activeSchemeId);
  return i < 0 ? 0 : i;
}

/** A design (or project) with schemes turned into one `surfaces` map; other fields untouched. */
export function designWithoutSchemes(v: Json & { schemes: LegacyScheme[] }, scheme?: LegacyScheme): Json {
  const { schemes, activeSchemeId: _a, ...rest } = v;
  const s = scheme ?? schemes[activeSchemeIndex(v)];
  return { ...rest, surfaces: { ...((rest.surfaces as Record<string, string>) ?? {}), ...(s?.surfaces ?? {}) } };
}

/**
 * Daylight moved out of the camera settings (`environment.daylight`) to the design itself
 * (`daylight`). The old time and sky were never shown (the feature was switched off), so only the
 * home's facing is carried over; time and weather start at the new defaults.
 */
export function upgradeDaylight(raw: unknown): unknown {
  if (!isObj(raw) || isObj(raw.daylight)) return raw;
  const old = isObj(raw.environment) ? raw.environment.daylight : undefined;
  if (!isObj(old) || typeof old.northAngle !== 'number' || old.northAngle === 0) return raw;
  return { ...raw, daylight: { northAngle: old.northAngle } };
}

/**
 * The material library grows with the app (library 2 added the furniture finishes). A project or
 * stored design made with an older library is given the materials added since, once; it records
 * the library it now has, so a material the user deletes afterwards stays deleted.
 */
export function upgradeLibrary(raw: unknown): unknown {
  if (!isObj(raw) || !isObj(raw.materials)) return raw;
  const have = typeof raw.materialLibrary === 'number' ? raw.materialLibrary : 1;
  if (have >= MATERIAL_LIBRARY) return raw;
  const materials: Json = { ...raw.materials };
  for (let v = have + 1; v <= MATERIAL_LIBRARY; v++) {
    for (const m of LIBRARY_ADDITIONS[v] ?? []) if (!(m.id in materials)) materials[m.id] = m;
  }
  return { ...raw, materials, materialLibrary: MATERIAL_LIBRARY };
}

/** Project fields that are not part of a design (mirrors NOT_DESIGN in designPresets). */
const NOT_DESIGN = ['name', 'presets', 'activePresetId', 'schema', 'units'];

/**
 * Bring a raw project (or a stored preset design) from schemes to `surfaces`. Anything without
 * schemes is returned unchanged, so this is safe to run on every parse.
 */
export function upgradeSchemes(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  let out: Json = raw;
  if (hasSchemes(raw)) {
    const active = activeSchemeIndex(raw);
    out = designWithoutSchemes(raw);
    // Only a whole project carries presets; a stored design never does.
    const isProject = 'name' in raw || 'presets' in raw;
    if (isProject) {
      const presets = Array.isArray(raw.presets) ? [...(raw.presets as unknown[])] : [];
      const base: Json = { ...raw };
      for (const k of NOT_DESIGN) delete base[k];
      const now = Date.now();
      const hadPresets = presets.length > 0;
      raw.schemes.forEach((s, i) => {
        const keepActive = i === active && !hadPresets && raw.schemes.length > 1;
        if (i === active && !keepActive) return;
        presets.push({
          id: `preset-scheme-${s.id}`, name: s.name || `Scheme ${i + 1}`, createdAt: now, updatedAt: now,
          design: designWithoutSchemes(base as Json & { schemes: LegacyScheme[] }, s),
        });
        if (keepActive) out.activePresetId = `preset-scheme-${s.id}`;
      });
      out.presets = presets;
    }
  }
  if (Array.isArray(out.presets)) {
    out.presets = (out.presets as unknown[]).map((p) => (isObj(p) && hasSchemes(p.design) ? { ...p, design: designWithoutSchemes(p.design) } : p));
  }
  return out;
}

/** Deep-convert any stored design inside a patch value (a whole preset, a presets array, ...). */
function upgradeValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(upgradeValue);
  if (!isObj(v)) return v;
  if (hasSchemes(v)) return designWithoutSchemes(v);
  if (isObj(v.design) && hasSchemes(v.design)) return { ...v, design: designWithoutSchemes(v.design) };
  return v;
}

/**
 * Rewrite version-history patches recorded against a project with schemes so they apply to the
 * upgraded project. Finishes of the scheme that was active when the file was saved map to
 * `surfaces`; changes to other schemes (and to which scheme was active) have nothing left to act
 * on and are dropped. Old versions therefore show the saved scheme's finishes.
 */
export function upgradeHistoryPatches(patches: Patch[], activeIndex: number): Patch[] {
  const out: Patch[] = [];
  for (const p of patches) {
    const [head, idx, part] = p.path;
    if (head === 'activeSchemeId') continue;
    if (head === 'schemes') {
      if (Number(idx) !== activeIndex || part !== 'surfaces') continue;
      out.push({ ...p, op: p.path.length === 3 ? 'replace' : p.op, path: ['surfaces', ...p.path.slice(3)] });
      continue;
    }
    if (head === 'presets') {
      // Paths into a stored design's schemes cannot be mapped; whole values are converted.
      if (p.path[2] === 'design' && (p.path[3] === 'schemes' || p.path[3] === 'activeSchemeId')) continue;
      out.push('value' in p ? { ...p, value: upgradeValue(p.value) } : p);
      continue;
    }
    out.push(p);
  }
  return out;
}
