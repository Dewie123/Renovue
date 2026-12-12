// Editing commands. Each runs as one undoable step on the project store.
import type { BuiltIn, BuiltInTemplate, Ceiling, ElectricalKind, Light, LightKind, Opening, OpeningKind, Project, TreatmentKind, Vec2, Wall, WallFeature, WallType, WindowTreatment } from './types';
import { newId, useProject } from './store';
import { ELECTRICAL_PRESETS, LIGHT_PRESETS, OPENING_DEFAULTS, SG, SKIRTING_DEFAULT, WALL_PRESETS } from './presets';
import { dist, dot, lineIntersect, norm, pointInPolygon, sub } from '../geometry/vec';
import { findFaces, interiorPoint, roomOutline } from '../geometry/plan';
import { healAt, railAt, removeWall, samePoint, splitWallsAt, tidyWalls, type Rail } from './wallGraph';

const same = samePoint;

export interface WallSpec { type: WallType; thickness: number; height?: number }

const wallFrom = (id: string, a: Vec2, b: Vec2, spec: WallSpec, levelId: string): Wall => ({
  id, levelId, a: { ...a }, b: { ...b }, thickness: spec.thickness, height: spec.height ?? SG.ceilingHeight,
  type: spec.type, phase: 'existing', noHack: WALL_PRESETS[spec.type].noHack,
});

/**
 * Draw a wall. It is joined into the plan properly (wallGraph.ts): walls it touches or crosses are
 * split there, and where it runs along a wall that is already there, that part of it is not added.
 */
export function addWall(a: Vec2, b: Vec2, spec: WallSpec, levelId: string): string | null {
  if (dist(a, b) < 10) return null;
  const id = newId('w');
  useProject.getState().update('Draw wall', (d) => {
    d.walls[id] = wallFrom(id, a, b, spec, levelId);
    tidyWalls(d, levelId, { fresh: [id] });
  });
  return id;
}

/**
 * Draw a rectangular room: four walls and its name. Sides that run along walls already there use
 * those walls. A room drawn inside another room (a storeroom in a corner of the living room) leaves
 * the outer room whole, with its name moved out of the new room if that is where it was.
 */
export function addRectRoom(p0: Vec2, p1: Vec2, spec: WallSpec, levelId: string, name = 'Room') {
  const x0 = Math.min(p0.x, p1.x);
  const x1 = Math.max(p0.x, p1.x);
  const y0 = Math.min(p0.y, p1.y);
  const y1 = Math.max(p0.y, p1.y);
  if (x1 - x0 < 300 || y1 - y0 < 300) return;
  const corners = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const centre = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  useProject.getState().update('Draw room', (d) => {
    const rooms = Object.values(d.rooms).filter((r) => r.levelId === levelId);
    const before = findFaces(d as Project, levelId);
    const outlineBefore = new Map(rooms.map((r) => [r.id, roomOutline(before, r.seed)]));
    const created: string[] = [];
    for (let i = 0; i < 4; i++) {
      const id = newId('w');
      d.walls[id] = wallFrom(id, corners[i], corners[(i + 1) % 4], spec, levelId);
      created.push(id);
    }
    tidyWalls(d, levelId, { fresh: created });

    // The space the new name will label. A room whose own name now sits inside it has had this room
    // cut out of it: its name moves to the largest part of it that is left.
    const faces = findFaces(d as Project, levelId);
    const mine = roomOutline(faces, centre);
    let vacant = true;
    if (mine) {
      for (const r of rooms) {
        if (!pointInPolygon(r.seed, mine.centre)) continue;
        const old = outlineBefore.get(r.id);
        const rest = !old ? [] : faces
          .filter((f) => f !== mine && pointInPolygon(interiorPoint(f.inner, [mine.centre]), old.centre))
          .filter((f) => !rooms.some((q) => q.id !== r.id && roomOutline(faces, q.seed) === f))
          .sort((p, q) => q.areaM2 - p.areaM2);
        if (rest[0]) {
          const s = interiorPoint(rest[0].inner, [mine.centre]);
          r.seed = { x: Math.round(s.x), y: Math.round(s.y) };
        } else vacant = false; // the rectangle was drawn over a room that already has a name
      }
    }
    if (!vacant) return;
    const rid = newId('r');
    d.rooms[rid] = { id: rid, levelId, name, seed: centre, ceilingHeight: SG.ceilingHeight, floorOffset: 0, skirting: { ...SKIRTING_DEFAULT } };
  });
}

export function addRoomLabel(seed: Vec2, levelId: string, name: string) {
  useProject.getState().update('Name room', (d) => {
    const id = newId('r');
    d.rooms[id] = { id, levelId, name, seed: { ...seed }, ceilingHeight: SG.ceilingHeight, floorOffset: 0, skirting: { ...SKIRTING_DEFAULT } };
  });
}

/** Move every wall endpoint at `from` to `to` (keeps junctions connected). */
export function moveNode(from: Vec2, to: Vec2, levelId: string, coalesce = 'node-drag') {
  useProject.getState().update('Move corner', (d) => {
    for (const w of Object.values(d.walls)) {
      if (w.levelId !== levelId) continue;
      if (same(w.a, from)) w.a = { ...to };
      if (same(w.b, from)) w.b = { ...to };
    }
  }, coalesce);
}

/** For each end of a wall: the wall it stands on, if it is the stem of a T there (see railAt). */
export interface WallRails { a: Rail | null; b: Rail | null }

/** The rails of a wall as the plan stands now. Taken once when a drag starts, and kept for all of it. */
export function wallRails(id: string): WallRails | null {
  const p = useProject.getState().project;
  const w = p.walls[id];
  return w ? { a: railAt(p, w, w.a), b: railAt(p, w, w.b) } : null;
}

/**
 * Translate a wall. At an ordinary corner the walls it meets stretch to follow, so a room stays
 * closed. Where the wall is the stem of a T, standing on a straight wall that carries on past it,
 * only the stem moves: its end slides along that wall, which stays exactly where it is (and runs
 * off its end as a free end if dragged past it).
 */
export function moveWall(id: string, delta: Vec2, coalesce = 'wall-drag', rails?: WallRails | null) {
  useProject.getState().update('Move wall', (d) => {
    const w = d.walls[id];
    if (!w) return;
    const r = rails ?? { a: railAt(d, w, w.a), b: railAt(d, w, w.b) };
    const a0 = { ...w.a };
    const b0 = { ...w.b };
    const dir = norm(sub(b0, a0));
    const moved = (e: Vec2, rail: Rail | null): Vec2 => {
      const free = { x: e.x + delta.x, y: e.y + delta.y };
      return rail ? lineIntersect(free, dir, rail.p, rail.d) ?? free : free;
    };
    const a1 = moved(a0, r.a);
    const b1 = moved(b0, r.b);
    for (const o of Object.values(d.walls)) {
      if (o.levelId !== w.levelId || o.id === id) continue;
      for (const end of ['a', 'b'] as const) {
        if (!r.a && same(o[end], a0)) o[end] = { ...a1 };
        else if (!r.b && same(o[end], b0)) o[end] = { ...b1 };
      }
    }
    w.a = a1;
    w.b = b1;
    // The wall the stem stood on is one piece again where the stem left it, and split where it now stands.
    for (const [rail, from, to] of [[r.a, a0, a1], [r.b, b0, b1]] as const) {
      if (!rail) continue;
      healAt(d, from, w.levelId);
      splitWallsAt(d, to, w.levelId, id);
    }
  }, coalesce);
}

/**
 * After a wall or corner has been dragged and let go: join the walls that were moved into the plan
 * where they now lie (split what they touch or cross; drop what lies on top of another wall).
 * Not done during the drag, when a wall passing over another must not swallow it.
 */
export function settleWalls(levelId: string, moved: string[], label: string, coalesce: string) {
  useProject.getState().update(label, (d) => void tidyWalls(d, levelId, { fresh: moved }), coalesce);
}

/**
 * Set a wall's length by moving its end point b along the wall direction.
 *
 * Walls that meet b at an angle (the room's side walls and partitions) are translated
 * with the end rather than skewed, so a square room stays square, like pushing the
 * end wall out on site. That carries on through straight runs of those walls. Walls
 * continuing in line with this one, and any wall that merely touches a translated
 * node, stretch to follow.
 */
export function setWallLength(id: string, length: number) {
  const w = useProject.getState().project.walls[id];
  if (!w || length < 10) return;
  const dir = norm(sub(w.b, w.a));
  const delta = { x: w.a.x + dir.x * length - w.b.x, y: w.a.y + dir.y * length - w.b.y };
  if (Math.hypot(delta.x, delta.y) < 1e-6) return;
  useProject.getState().update('Set wall length', (d) => {
    const walls = Object.values(d.walls).filter((o) => o.levelId === w.levelId);
    const moved: Vec2[] = [{ ...w.b }];
    const translated = new Set<string>([id]);
    const wallDir = (o: Wall) => norm(sub(o.b, o.a));
    // Walk outwards from b through walls that are not parallel to the edited wall.
    const queue: Vec2[] = [{ ...w.b }];
    while (queue.length) {
      const n = queue.shift()!;
      for (const o of walls) {
        if (translated.has(o.id)) continue;
        const atA = same(o.a, n), atB = same(o.b, n);
        if (!atA && !atB) continue;
        if (Math.abs(dot(wallDir(o), dir)) > 0.5) continue; // in line with the edit: stretches instead
        translated.add(o.id);
        const far = atA ? o.b : o.a;
        if (!moved.some((m) => same(m, far))) { moved.push({ ...far }); queue.push({ ...far }); }
      }
    }
    for (const o of walls) {
      if (o.id === id) { o.b = { x: o.b.x + delta.x, y: o.b.y + delta.y }; continue; }
      const hitA = moved.some((m) => same(m, o.a));
      const hitB = moved.some((m) => same(m, o.b));
      if (hitA) o.a = { x: o.a.x + delta.x, y: o.a.y + delta.y };
      if (hitB) o.b = { x: o.b.x + delta.x, y: o.b.y + delta.y };
    }
    tidyWalls(d, w.levelId, { fresh: translated });
  }, `len-${id}`);
}

export function deleteWall(id: string) {
  useProject.getState().update('Delete wall', (d) => {
    const w = d.walls[id];
    if (!w) return;
    const ends = [{ ...w.a }, { ...w.b }];
    removeWall(d, id);
    // A wall this one stood on (it was the stem of a T) is one piece again.
    for (const p of ends) healAt(d, p, w.levelId);
  });
}

export function addOpening(wallId: string, kind: OpeningKind, offset: number, width: number, height: number, sill: number, style: string) {
  const id = newId('o');
  useProject.getState().update(`Add ${kind}`, (d) => {
    const w = d.walls[wallId];
    if (!w) return;
    const L = dist(w.a, w.b);
    const half = width / 2;
    const off = Math.max(half + 20, Math.min(L - half - 20, offset));
    const o: Opening = {
      id, wallId, kind, style, offset: off, width: Math.min(width, L - 40), height, sill, flipX: false, flipY: false,
      glassTransmittance: kind === 'window' ? 0.7 : 0, ...OPENING_DEFAULTS,
    };
    d.openings[id] = o;
  });
  return id;
}

export function addLight(p: Vec2, kind: LightKind, levelId: string) {
  const id = newId('l');
  const preset = LIGHT_PRESETS[kind];
  useProject.getState().update('Add light', (d) => {
    const l: Light = {
      id, levelId, name: '', kind, position: { ...p }, lumens: preset.lumens, cct: preset.cct, cri: 90,
      beamAngle: preset.beamAngle, dimmer: 1, on: true, size: preset.size,
      elevation: kind === 'lamp' ? 1200 : kind === 'wall' ? 1800 : kind === 'pendant' ? 1900 : undefined,
    };
    d.lights[id] = l;
  });
  return id;
}

export function addElectrical(kind: ElectricalKind, wallId: string, offset: number, side: 'L' | 'R', levelId: string) {
  const id = newId('e');
  useProject.getState().update('Add electrical point', (d) => {
    d.electrical[id] = {
      id, levelId, kind, wallId, side, offset, elevation: ELECTRICAL_PRESETS[kind].elevation, controls: [], label: '',
    };
  });
  return id;
}

export function deleteSelection(sel: { type: string; id: string } | null) {
  if (!sel) return;
  const st = useProject.getState();
  switch (sel.type) {
    case 'wall':
      deleteWall(sel.id);
      break;
    case 'opening':
      st.update('Delete opening', (d) => {
        delete d.openings[sel.id];
        for (const t of Object.values(d.treatments)) if (t.openingId === sel.id) delete d.treatments[t.id];
      });
      break;
    case 'room':
      st.update('Delete room label', (d) => void delete d.rooms[sel.id]);
      break;
    case 'light':
      st.update('Delete light', (d) => void delete d.lights[sel.id]);
      break;
    case 'electrical':
      st.update('Delete electrical point', (d) => void delete d.electrical[sel.id]);
      break;
    case 'object':
      st.update('Delete object', (d) => void delete d.objects[sel.id]);
      break;
    case 'feature':
      st.update('Delete wall feature', (d) => void delete d.features[sel.id]);
      break;
    case 'treatment':
      st.update('Delete curtain / blind', (d) => void delete d.treatments[sel.id]);
      break;
    case 'builtin':
      st.update('Delete built-in', (d) => void delete d.builtins[sel.id]);
      break;
  }
}

export function assignMaterial(surfaceKey: string, materialId: string) {
  useProject.getState().update('Assign material', (d) => {
    d.surfaces[surfaceKey] = materialId;
  });
}

// ---- Renovation customisations ---------------------------------------------------------------

export const FEATURE_KINDS: { kind: WallFeature['kind']; label: string }[] = [
  { kind: 'finish', label: 'Feature finish (paint / wallpaper / tile / stone)' },
  { kind: 'slats', label: 'Timber slats' },
  { kind: 'fluted', label: 'Fluted panel' },
  { kind: 'panelled', label: 'Wainscot / panel moulding' },
  { kind: 'shelf', label: 'Floating shelf' },
];

/** Add a wall feature spanning the whole face, with sensible defaults per kind. */
export function addFeature(wallId: string, side: 'L' | 'R', kind: WallFeature['kind'], range: [number, number]) {
  const id = newId('f');
  useProject.getState().update(`Add ${kind}`, (d) => {
    const w = d.walls[wallId];
    if (!w) return;
    const [a, b] = [Math.min(...range), Math.max(...range)];
    const base: WallFeature = {
      id, wallId, side, kind, start: a, end: b, bottom: 0, top: w.height, depth: 2, materialId: 'paint-sage',
      module: 40, gap: 20, panelsX: 3, panelsY: 1, ledLumensPerM: 0, ledCct: 3000, label: '',
    };
    const presets: Record<WallFeature['kind'], Partial<WallFeature>> = {
      finish: {},
      slats: { materialId: 'slat-oak', backMaterialId: 'felt-black', depth: 20, module: 40, gap: 15 },
      fluted: { materialId: 'fluted-white', depth: 12, module: 30 },
      panelled: { materialId: 'paint-white', top: 1000, depth: 10, panelsX: Math.max(1, Math.round((b - a) / 700)) },
      shelf: { materialId: 'laminate-walnut', bottom: 1200, top: 1230, depth: 250, module: 30, start: (a + b) / 2 - 600, end: (a + b) / 2 + 600 },
    };
    d.features[id] = { ...base, ...presets[kind] };
  });
  return id;
}

export const TREATMENT_KINDS: { kind: TreatmentKind; label: string; defaults: Partial<WindowTreatment> }[] = [
  { kind: 'curtain', label: 'Curtains', defaults: { materialId: 'fabric-dimout-linen', mount: 'ceiling', open: 0.7 } },
  { kind: 'day-night', label: 'Day & night curtains', defaults: { materialId: 'fabric-blackout-beige', mount: 'ceiling', open: 0.7 } },
  { kind: 'sheer', label: 'Sheer only', defaults: { materialId: 'fabric-sheer-white', mount: 'ceiling', open: 0.2 } },
  { kind: 'roller', label: 'Roller blind', defaults: { materialId: 'blind-roller-white', mount: 'recess', open: 0.3 } },
  { kind: 'zebra', label: 'Zebra blind', defaults: { materialId: 'blind-zebra-beige', mount: 'recess', open: 0.3 } },
  { kind: 'venetian', label: 'Venetian blind', defaults: { materialId: 'blind-venetian-white', mount: 'recess', open: 0.1, tilt: 30 } },
  { kind: 'vertical', label: 'Vertical blind', defaults: { materialId: 'fabric-linen', mount: 'wall', open: 0.2, tilt: 30 } },
  { kind: 'roman', label: 'Roman blind', defaults: { materialId: 'fabric-linen', mount: 'wall', open: 0.4 } },
];

export function addTreatment(openingId: string, kind: TreatmentKind) {
  const id = newId('t');
  const preset = TREATMENT_KINDS.find((k) => k.kind === kind)!;
  useProject.getState().update(`Add ${preset.label.toLowerCase()}`, (d) => {
    d.treatments[id] = {
      id, openingId, kind, mount: 'ceiling', drop: 'floor', overlap: 150, open: 0.7, tilt: 20,
      materialId: 'fabric-linen', sheerMaterialId: 'fabric-sheer-white', side: 'auto', ...preset.defaults,
    };
  });
  return id;
}

/** Set (or clear with null) the false-ceiling design of a room. */
export function setCeilingDesign(roomId: string, kind: Ceiling['kind'] | null, lboxWalls: string[] = []) {
  useProject.getState().update('Ceiling design', (d) => {
    const existing = Object.values(d.ceilings).find((c) => c.roomId === roomId);
    if (!kind) {
      if (existing) delete d.ceilings[existing.id];
      return;
    }
    if (existing) {
      existing.kind = kind;
      if (kind === 'lbox' && existing.walls.length === 0) existing.walls = lboxWalls;
      return;
    }
    const room = d.rooms[roomId];
    const id = newId('c');
    d.ceilings[id] = {
      id, roomId, kind, height: Math.max(2200, (room?.ceilingHeight ?? SG.ceilingHeight) - 200), band: kind === 'lbox' ? 450 : 600,
      walls: lboxWalls, cove: kind === 'perimeter' || kind === 'island', coveLip: 120, coveLumensPerM: 800, coveCct: 3000, coveOn: true,
      materialId: 'paint-ceiling',
    };
  });
}

// ---- Built-ins ----------------------------------------------------------------------------------

export function addBuiltin(b: BuiltIn) {
  useProject.getState().update(`Add ${b.name || b.kind}`, (d) => {
    if (!d.builtins) d.builtins = {};
    d.builtins[b.id] = JSON.parse(JSON.stringify(b));
  });
  return b.id;
}

export function updateBuiltin(id: string, patch: Partial<BuiltIn>, label = 'Edit built-in', coalesce?: string) {
  useProject.getState().update(label, (d) => {
    const b = d.builtins?.[id];
    if (!b) return;
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete (b as Record<string, unknown>)[k];
      else (b as Record<string, unknown>)[k] = v;
    }
  }, coalesce ?? `bi-${id}-${Object.keys(patch).join()}`);
}

export function setBuiltinParam(id: string, key: string, value: number | string | boolean) {
  useProject.getState().update('Edit built-in', (d) => {
    const b = d.builtins?.[id];
    if (b) b.params[key] = value;
  }, `bi-${id}-p-${key}`);
}

// ---- My carpentry (the user's own built-in templates) -------------------------------------------

/** Template fields without the id (what the custom-carpentry dialog edits). */
export type TemplateSpec = Omit<BuiltInTemplate, 'id'>;

export function addBuiltinTemplate(spec: TemplateSpec): string {
  const id = newId('tpl');
  useProject.getState().update(`Add “${spec.name}” to My carpentry`, (d) => {
    if (!d.builtinTemplates) d.builtinTemplates = {};
    d.builtinTemplates[id] = JSON.parse(JSON.stringify({ ...spec, id }));
  });
  return id;
}

export function updateBuiltinTemplate(id: string, spec: TemplateSpec) {
  useProject.getState().update(`Edit “${spec.name}”`, (d) => {
    if (d.builtinTemplates?.[id]) d.builtinTemplates[id] = JSON.parse(JSON.stringify({ ...spec, id }));
  });
}

/** Removes the template only: items already placed from it stay in the plan. */
export function deleteBuiltinTemplate(id: string) {
  const name = useProject.getState().project.builtinTemplates?.[id]?.name ?? 'item';
  useProject.getState().update(`Delete “${name}” from My carpentry`, (d) => {
    delete d.builtinTemplates?.[id];
  });
}

/** Save a placed built-in (its size, options and current finishes) as a My carpentry template. */
export function templateFromBuiltin(b: BuiltIn): TemplateSpec {
  return {
    kind: b.kind, name: b.name || b.kind, width: b.width, depth: b.depth, height: b.height, elevation: b.elevation,
    params: { ...b.params }, materials: { ...b.materials },
  };
}
