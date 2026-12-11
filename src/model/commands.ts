// Editing commands. Each runs as one undoable step on the project store.
import type { Draft } from 'immer';
import type { BuiltIn, ElectricalKind, Light, LightKind, Opening, OpeningKind, Project, Vec2, Wall, WallType } from './types';
import { newId, useProject } from './store';
import { ELECTRICAL_PRESETS, LIGHT_PRESETS, OPENING_DEFAULTS, SG, SKIRTING_DEFAULT, WALL_PRESETS } from './presets';
import { closestOnSegment, dist, dot, norm, sub } from '../geometry/vec';

const SNAP = 2; // mm: endpoints closer than this are the same node

const same = (a: Vec2, b: Vec2) => dist(a, b) <= SNAP;

/** Split any wall whose interior contains point p (T-junction). Openings stay on the correct piece. */
function splitWallsAt(d: Draft<Project>, p: Vec2, levelId: string, exceptId?: string) {
  for (const w of Object.values(d.walls)) {
    if (w.id === exceptId || w.levelId !== levelId) continue;
    if (same(w.a, p) || same(w.b, p)) continue;
    const c = closestOnSegment(p, w.a, w.b);
    if (c.distance > SNAP || c.t <= 0 || c.t >= 1) continue;
    const L = dist(w.a, w.b);
    const cut = c.t * L;
    const id2 = newId('w');
    const w2: Wall = { ...JSON.parse(JSON.stringify(w)), id: id2, a: { ...c.point } };
    w.b = { ...c.point };
    d.walls[id2] = w2;
    for (const o of Object.values(d.openings)) {
      if (o.wallId !== w.id) continue;
      if (o.offset > cut) {
        o.wallId = id2;
        o.offset -= cut;
      }
    }
  }
}

/** Split the new wall where existing wall endpoints lie on it. */
function splitNewWall(d: Draft<Project>, w: Draft<Wall>) {
  const pts: Vec2[] = [];
  for (const o of Object.values(d.walls)) {
    if (o.id === w.id || o.levelId !== w.levelId) continue;
    for (const p of [o.a, o.b]) {
      const c = closestOnSegment(p, w.a, w.b);
      if (c.distance <= SNAP && c.t > 0.0001 && c.t < 0.9999 && !same(p, w.a) && !same(p, w.b)) pts.push({ ...p });
    }
  }
  if (!pts.length) return;
  const dir = norm(sub(w.b, w.a));
  pts.sort((p, q) => dot(sub(p, w.a), dir) - dot(sub(q, w.a), dir));
  const end = { ...w.b };
  let cur = w;
  for (const p of pts) {
    cur.b = { ...p };
    const id = newId('w');
    const next: Wall = { ...JSON.parse(JSON.stringify(cur)), id, a: { ...p }, b: { ...end } };
    d.walls[id] = next;
    cur = d.walls[id];
  }
}

export interface WallSpec { type: WallType; thickness: number; height?: number }

export function addWall(a: Vec2, b: Vec2, spec: WallSpec, levelId: string): string | null {
  if (dist(a, b) < 10) return null;
  const id = newId('w');
  useProject.getState().update('Draw wall', (d) => {
    splitWallsAt(d, a, levelId);
    splitWallsAt(d, b, levelId);
    d.walls[id] = {
      id, levelId, a: { ...a }, b: { ...b }, thickness: spec.thickness, height: spec.height ?? SG.ceilingHeight,
      type: spec.type, phase: 'existing', noHack: WALL_PRESETS[spec.type].noHack,
    };
    splitNewWall(d, d.walls[id]);
  });
  return id;
}

export function addRectRoom(p0: Vec2, p1: Vec2, spec: WallSpec, levelId: string, name = 'Room') {
  const x0 = Math.min(p0.x, p1.x);
  const x1 = Math.max(p0.x, p1.x);
  const y0 = Math.min(p0.y, p1.y);
  const y1 = Math.max(p0.y, p1.y);
  if (x1 - x0 < 300 || y1 - y0 < 300) return;
  const corners = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  useProject.getState().update('Draw room', (d) => {
    const created: string[] = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      // Skip edges that already exist (rooms drawn against existing walls).
      const exists = Object.values(d.walls).some((w) => w.levelId === levelId && ((same(w.a, a) && same(w.b, b)) || (same(w.a, b) && same(w.b, a))));
      if (exists) continue;
      splitWallsAt(d, a, levelId);
      splitWallsAt(d, b, levelId);
      const id = newId('w');
      d.walls[id] = {
        id, levelId, a: { ...a }, b: { ...b }, thickness: spec.thickness, height: spec.height ?? SG.ceilingHeight,
        type: spec.type, phase: 'existing', noHack: WALL_PRESETS[spec.type].noHack,
      };
      created.push(id);
    }
    for (const id of created) if (d.walls[id]) splitNewWall(d, d.walls[id]);
    const rid = newId('r');
    d.rooms[rid] = { id: rid, levelId, name, seed: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, ceilingHeight: SG.ceilingHeight, floorOffset: 0, skirting: { ...SKIRTING_DEFAULT } };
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

/** Translate a wall; connected walls stretch to follow. */
export function moveWall(id: string, delta: Vec2, coalesce = 'wall-drag') {
  useProject.getState().update('Move wall', (d) => {
    const w = d.walls[id];
    if (!w) return;
    const a0 = { ...w.a };
    const b0 = { ...w.b };
    for (const o of Object.values(d.walls)) {
      if (o.levelId !== w.levelId) continue;
      if (same(o.a, a0)) o.a = { x: o.a.x + delta.x, y: o.a.y + delta.y };
      else if (same(o.a, b0)) o.a = { x: o.a.x + delta.x, y: o.a.y + delta.y };
      if (same(o.b, a0)) o.b = { x: o.b.x + delta.x, y: o.b.y + delta.y };
      else if (same(o.b, b0)) o.b = { x: o.b.x + delta.x, y: o.b.y + delta.y };
    }
  }, coalesce);
}

/** Set a wall's length by moving its end point b along the wall direction (connected walls follow). */
export function setWallLength(id: string, length: number) {
  const w = useProject.getState().project.walls[id];
  if (!w || length < 10) return;
  const dir = norm(sub(w.b, w.a));
  const to = { x: w.a.x + dir.x * length, y: w.a.y + dir.y * length };
  moveNode(w.b, to, w.levelId, `len-${id}`);
}

export function deleteWall(id: string) {
  useProject.getState().update('Delete wall', (d) => {
    delete d.walls[id];
    for (const o of Object.values(d.openings)) if (o.wallId === id) delete d.openings[o.id];
    for (const e of Object.values(d.electrical)) if (e.wallId === id) delete d.electrical[e.id];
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
      st.update('Delete opening', (d) => void delete d.openings[sel.id]);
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
    case 'builtin':
      st.update('Delete built-in', (d) => void delete d.builtins[sel.id]);
      break;
  }
}

export function assignMaterial(surfaceKey: string, materialId: string) {
  useProject.getState().update('Assign material', (d) => {
    const s = d.schemes.find((x) => x.id === d.activeSchemeId) ?? d.schemes[0];
    s.surfaces[surfaceKey] = materialId;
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
