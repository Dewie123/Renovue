// What a material dropped on the 2D plan lands on: a built-in, a wall feature, a curtain or blind,
// a wall face, or a room's floor (Alt: its ceiling). Pure geometry, shared by the drag preview
// (highlight + label) and the drop itself so they always agree.
import type { Material, Project, Room, Vec2 } from '../model/types';
import type { RoomOutline, WallSolved } from '../geometry/plan';
import { add, dot, mul, pointInPolygon, sub } from '../geometry/vec';
import { catalogueEntry } from '../model/builtins';
import { SLOT_PREFERENCE } from '../model/materialOps';
import { hitBuiltin } from './PlanBuiltins';

export type DropHighlight =
  | { kind: 'segment'; a: Vec2; b: Vec2 }
  | { kind: 'polygon'; poly: Vec2[] }
  | { kind: 'builtin'; id: string };

export interface DropTarget {
  /** Scheme surface key the material is assigned to (null = nothing suitable here). */
  key: string | null;
  label: string;
  highlight?: DropHighlight;
}

const FACE_ZONE = 350; // mm beyond the wall face that still counts as "on the wall"

export function dropTargetAt(
  project: Project, levelId: string, walls: Map<string, WallSolved>,
  rooms: { room: Room; outline?: RoomOutline }[], p: Vec2, scale: number, m: Material | undefined, alt: boolean,
): DropTarget | null {
  const tol = Math.max(60, 10 / scale);

  // 1. Built-ins: the first finish slot that accepts this kind of material.
  const bid = hitBuiltin(project, levelId, p, tol / 2);
  if (bid) {
    const b = project.builtins[bid];
    const slots = catalogueEntry(b.kind).slots;
    const ordered = [...slots].sort((x, y) => rank(x.slot) - rank(y.slot));
    const slot = m ? ordered.find((s) => s.categories.includes(m.category)) : ordered[0];
    const name = b.name || catalogueEntry(b.kind).label;
    if (!slot) return { key: null, label: `${m?.category ?? 'This'} can't be used on ${name}`, highlight: { kind: 'builtin', id: bid } };
    return { key: `builtin:${bid}:${slot.slot}`, label: `${name} · ${slot.label}`, highlight: { kind: 'builtin', id: bid } };
  }

  // 2. Nearest wall face (within the wall or a short zone in front of the face).
  let best: { ws: WallSolved; side: 'L' | 'R'; t: number; d: number } | null = null;
  for (const ws of walls.values()) {
    if (ws.wall.levelId !== levelId) continue;
    const rel = sub(p, ws.wall.a);
    const t = dot(rel, ws.dir);
    if (t < -tol || t > ws.length + tol) continue;
    const off = dot(rel, ws.normal); // + = L side
    const half = ws.wall.thickness / 2;
    const d = Math.abs(off) - half; // distance in front of the face (negative = inside the wall)
    if (d > Math.max(FACE_ZONE, tol)) continue;
    const side: 'L' | 'R' = off >= 0 ? 'L' : 'R';
    const range = side === 'L' ? ws.leftRange : ws.rightRange;
    if (t < Math.min(...range) - tol || t > Math.max(...range) + tol) continue;
    if (!best || d < best.d) best = { ws, side, t, d };
  }

  if (best) {
    const { ws, side, t } = best;
    const s = side === 'L' ? 1 : -1;
    const faceOff = mul(ws.normal, s * (ws.wall.thickness / 2));
    const seg = (r0: number, r1: number): DropHighlight => ({
      kind: 'segment', a: add(add(ws.wall.a, mul(ws.dir, r0)), faceOff), b: add(add(ws.wall.a, mul(ws.dir, r1)), faceOff),
    });
    // Curtains and blinds on a window in this face, when the drop is at the window.
    for (const tr of Object.values(project.treatments)) {
      const o = ws.openings.find((x) => x.id === tr.openingId);
      if (!o || Math.abs(t - o.offset) > o.width / 2 + 150) continue;
      return { key: `treatment:${tr.id}`, label: `${tr.kind} on ${o.kind}`, highlight: seg(o.offset - o.width / 2 - 150, o.offset + o.width / 2 + 150) };
    }
    // Wall features on this face covering the drop point.
    for (const f of Object.values(project.features)) {
      if (f.wallId !== ws.wall.id || f.side !== side) continue;
      if (t < Math.min(f.start, f.end) - tol || t > Math.max(f.start, f.end) + tol) continue;
      return { key: `feature:${f.id}`, label: f.label || `${f.kind} feature`, highlight: seg(f.start, f.end) };
    }
    const room = roomOnFace(ws, side, rooms);
    const range = side === 'L' ? ws.leftRange : ws.rightRange;
    return {
      key: `wall:${ws.wall.id}:${side}`,
      label: room ? `${room.name} wall` : `Wall face ${side === 'L' ? 'A' : 'B'}`,
      highlight: seg(range[0], range[1]),
    };
  }

  // 3. Room floor, or ceiling with Alt.
  for (const { room, outline } of rooms) {
    if (!outline || !pointInPolygon(p, outline.inner)) continue;
    return alt
      ? { key: `room:${room.id}:ceiling`, label: `${room.name} ceiling`, highlight: { kind: 'polygon', poly: outline.inner } }
      : { key: `room:${room.id}:floor`, label: `${room.name} floor (Alt: ceiling)`, highlight: { kind: 'polygon', poly: outline.inner } };
  }
  return null;
}

function rank(slot: string) {
  const i = SLOT_PREFERENCE.indexOf(slot);
  return i < 0 ? SLOT_PREFERENCE.length : i;
}

/** The room a wall face looks into, found by probing just in front of the face. */
function roomOnFace(ws: WallSolved, side: 'L' | 'R', rooms: { room: Room; outline?: RoomOutline }[]): Room | undefined {
  const s = side === 'L' ? 1 : -1;
  const mid = add(ws.wall.a, mul(ws.dir, ws.length / 2));
  const probe = add(mid, mul(ws.normal, s * (ws.wall.thickness / 2 + 100)));
  return rooms.find((r) => r.outline && pointInPolygon(probe, r.outline.inner))?.room;
}

/** MIME type for dragging a material id between panels and views. */
export const MATERIAL_MIME = 'application/x-renoview-material';

/** The material being dragged (dataTransfer contents are unreadable during dragover). */
export const draggedMaterial: { id: string | null } = { id: null };
