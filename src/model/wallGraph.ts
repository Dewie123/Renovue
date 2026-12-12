// Keeping the wall graph clean. The plan solver and the room finder both assume a proper graph:
// walls meet only at their end points, and no two walls lie on top of each other. Drawing does not
// guarantee that by itself (a storeroom drawn in the corner of a living room lays two of its walls
// along walls that are already there), so every wall edit ends with `tidyWalls`:
//
//   1. walls are split where another wall's end touches them, and where two walls cross;
//   2. of two walls between the same two corners, one is kept and takes over what hung on the other;
//   3. a wall that was only split to make that comparison is joined back into one piece.
//
// Everything that refers to a wall by id (doors and windows, electrical points, wall features,
// carpentry backed against it, finishes, L-box ceilings) follows the wall through a split or a join.
//
// Pure functions on plain mutable data (an Immer draft or parsed JSON); no store.
import { nanoid } from 'nanoid';
import type { Phase, Project, Vec2, Wall } from './types';
import { closestOnSegment, cross, dist, dot, norm, sub } from '../geometry/vec';

/** mm: end points closer than this are the same corner. */
export const SNAP = 2;

export const samePoint = (a: Vec2, b: Vec2) => dist(a, b) <= SNAP;

/** The parts of a project that walls and the things attached to them live in. */
export type WallData = Pick<Project, 'walls' | 'openings'>
  & Partial<Pick<Project, 'electrical' | 'features' | 'builtins' | 'surfaces' | 'ceilings' | 'treatments'>>;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const makeId = (prefix: string) => `${prefix}-${nanoid(8)}`;
const SIDES = ['L', 'R'] as const;
const other = (s: 'L' | 'R'): 'L' | 'R' => (s === 'L' ? 'R' : 'L');
const surfaceKey = (id: string, side: 'L' | 'R') => `wall:${id}:${side}`;
const levelWalls = (d: WallData, levelId: string) => Object.values(d.walls).filter((w) => w.levelId === levelId);
const phaseOf = (w: Wall): Phase => w.phase ?? 'existing';

/**
 * Can both walls be standing at the same time? A new wall and one to be hacked never are (one is
 * only in the "before" plan, the other only in the "after"), so those two may share a line: that is
 * how a wall is replaced by a different one.
 */
function coexist(a: Wall, b: Wall): boolean {
  const pa = phaseOf(a);
  const pb = phaseOf(b);
  return !((pa === 'new' && pb === 'demolish') || (pa === 'demolish' && pb === 'new'));
}

// ---- Splitting and joining one wall --------------------------------------------------------------

/**
 * Cut a wall in two at `p` (a point on it). The wall keeps its id and the part from a to p; the
 * new wall, returned, runs from p to the old b. Whatever is attached beyond the cut moves to the
 * new wall; a wall feature that spans the cut is cut with it.
 */
export function splitWall(d: WallData, w: Wall, p: Vec2): Wall {
  const dir = norm(sub(w.b, w.a));
  const cut = dist(w.a, p);
  const tail: Wall = { ...clone(w), id: makeId('w'), a: { ...p } };
  w.b = { ...p };
  d.walls[tail.id] = tail;
  for (const o of Object.values(d.openings)) {
    if (o.wallId === w.id && o.offset > cut) { o.wallId = tail.id; o.offset -= cut; }
  }
  for (const e of Object.values(d.electrical ?? {})) {
    if (e.wallId === w.id && e.offset > cut) { e.wallId = tail.id; e.offset -= cut; }
  }
  for (const f of Object.values(d.features ?? {})) {
    if (f.wallId !== w.id) continue;
    if (f.start >= cut - 1) {
      f.wallId = tail.id;
      f.start -= cut;
      f.end -= cut;
    } else if (f.end > cut + 1) {
      const id = makeId('f');
      d.features![id] = { ...clone(f), id, wallId: tail.id, start: 0, end: f.end - cut };
      f.end = cut;
    }
  }
  for (const b of Object.values(d.builtins ?? {})) {
    if (b.wallId === w.id && dot(sub(b.position, w.a), dir) > cut) b.wallId = tail.id;
  }
  if (d.surfaces) {
    for (const s of SIDES) {
      const m = d.surfaces[surfaceKey(w.id, s)];
      if (m !== undefined) d.surfaces[surfaceKey(tail.id, s)] = m;
    }
  }
  for (const c of Object.values(d.ceilings ?? {})) {
    if (c.walls.includes(w.id) && !c.walls.includes(tail.id)) c.walls.push(tail.id);
  }
  return tail;
}

/**
 * Are these two walls one straight wall that happens to be in two pieces? `head` must end where
 * `tail` starts, in line with it, and they must be the same kind of wall with the same finishes.
 */
function canJoin(d: WallData, head: Wall, tail: Wall): boolean {
  if (head.id === tail.id || head.levelId !== tail.levelId) return false;
  if (!samePoint(head.b, tail.a) || samePoint(head.a, tail.b)) return false;
  if (head.type !== tail.type || head.thickness !== tail.thickness || head.height !== tail.height) return false;
  if (phaseOf(head) !== phaseOf(tail) || !!head.noHack !== !!tail.noHack) return false;
  // In line: the shared corner lies on the straight line between the two far ends, between them.
  const c = closestOnSegment(head.b, head.a, tail.b);
  if (c.distance > SNAP || c.t <= 0 || c.t >= 1) return false;
  for (const s of SIDES) {
    if (d.surfaces?.[surfaceKey(head.id, s)] !== d.surfaces?.[surfaceKey(tail.id, s)]) return false;
  }
  for (const cl of Object.values(d.ceilings ?? {})) {
    if (cl.walls.includes(head.id) !== cl.walls.includes(tail.id)) return false;
  }
  return true;
}

/** Join `tail` onto the end of `head` (see canJoin). `head` keeps its id; `tail` is removed. */
function joinWalls(d: WallData, head: Wall, tail: Wall) {
  const shift = dist(head.a, head.b);
  for (const o of Object.values(d.openings)) {
    if (o.wallId === tail.id) { o.wallId = head.id; o.offset += shift; }
  }
  for (const e of Object.values(d.electrical ?? {})) {
    if (e.wallId === tail.id) { e.wallId = head.id; e.offset += shift; }
  }
  const features = d.features ?? {};
  for (const f of Object.values(features)) {
    if (f.wallId !== tail.id) continue;
    f.wallId = head.id;
    f.start += shift;
    f.end += shift;
    // A feature that was cut with the wall becomes one again.
    const { id: _i, start: _s, end: _e, ...rest } = f;
    const twin = Object.values(features).find((g) => {
      if (g.id === f.id || g.wallId !== head.id || Math.abs(g.end - f.start) > 2) return false;
      const { id: _gi, start: _gs, end: _ge, ...gRest } = g;
      return JSON.stringify(gRest) === JSON.stringify(rest);
    });
    if (twin) {
      twin.end = f.end;
      delete features[f.id];
    }
  }
  for (const b of Object.values(d.builtins ?? {})) if (b.wallId === tail.id) b.wallId = head.id;
  if (d.surfaces) for (const s of SIDES) delete d.surfaces[surfaceKey(tail.id, s)];
  for (const c of Object.values(d.ceilings ?? {})) c.walls = c.walls.filter((id) => id !== tail.id);
  head.b = { ...tail.b };
  delete d.walls[tail.id];
}

/** If exactly two walls meet at `p` and they are one straight wall in two pieces, join them. */
export function healAt(d: WallData, p: Vec2, levelId: string): boolean {
  const at = levelWalls(d, levelId).filter((w) => samePoint(w.a, p) || samePoint(w.b, p));
  if (at.length !== 2) return false;
  const [x, y] = at;
  if (canJoin(d, x, y)) { joinWalls(d, x, y); return true; }
  if (canJoin(d, y, x)) { joinWalls(d, y, x); return true; }
  return false;
}

/** Split every wall that passes through `p` (not at one of its ends) there. Returns whether any was. */
export function splitWallsAt(d: WallData, p: Vec2, levelId: string, exceptId?: string): boolean {
  let any = false;
  for (const w of levelWalls(d, levelId)) {
    if (w.id === exceptId || samePoint(w.a, p) || samePoint(w.b, p)) continue;
    const c = closestOnSegment(p, w.a, w.b);
    if (c.distance > SNAP || c.t <= 0 || c.t >= 1) continue;
    splitWall(d, w, p);
    any = true;
  }
  return any;
}

// ---- Removing a wall -------------------------------------------------------------------------------

/** Remove a wall and what cannot exist without it. Carpentry that stood against it stays, free-standing. */
export function removeWall(d: WallData, id: string) {
  delete d.walls[id];
  for (const o of Object.values(d.openings)) {
    if (o.wallId !== id) continue;
    delete d.openings[o.id];
    for (const t of Object.values(d.treatments ?? {})) if (t.openingId === o.id) delete d.treatments![t.id];
  }
  for (const e of Object.values(d.electrical ?? {})) if (e.wallId === id) delete d.electrical![e.id];
  for (const f of Object.values(d.features ?? {})) if (f.wallId === id) delete d.features![f.id];
  for (const b of Object.values(d.builtins ?? {})) {
    if (b.wallId === id) { delete b.wallId; delete b.side; }
  }
  if (d.surfaces) for (const s of SIDES) delete d.surfaces[surfaceKey(id, s)];
  for (const c of Object.values(d.ceilings ?? {})) c.walls = c.walls.filter((x) => x !== id);
}

/**
 * `keep` and `drop` run between the same two corners. Remove `drop`; what hung on it moves to
 * `keep`, at the same place in the plan: a door or window only where `keep` has none already, a
 * finish only on a side `keep` has none on.
 */
function absorbDuplicate(d: WallData, keep: Wall, drop: Wall) {
  const L = dist(keep.a, keep.b);
  const reversed = !samePoint(keep.a, drop.a);
  const along = (x: number) => (reversed ? L - x : x);
  const side = (s: 'L' | 'R') => (reversed ? other(s) : s);
  const kept = Object.values(d.openings).filter((o) => o.wallId === keep.id);
  for (const o of Object.values(d.openings)) {
    if (o.wallId !== drop.id) continue;
    const at = along(o.offset);
    if (kept.some((k) => Math.abs(k.offset - at) < (k.width + o.width) / 2)) continue; // removed with the wall, below
    o.wallId = keep.id;
    o.offset = at;
    if (reversed) { o.flipX = !o.flipX; o.flipY = !o.flipY; }
    for (const t of Object.values(d.treatments ?? {})) {
      if (reversed && t.openingId === o.id && t.side !== 'auto') t.side = other(t.side);
    }
  }
  for (const e of Object.values(d.electrical ?? {})) {
    if (e.wallId !== drop.id) continue;
    e.wallId = keep.id;
    e.offset = along(e.offset);
    e.side = side(e.side);
  }
  for (const f of Object.values(d.features ?? {})) {
    if (f.wallId !== drop.id) continue;
    const [s, e] = [along(f.start), along(f.end)];
    f.wallId = keep.id;
    f.start = Math.min(s, e);
    f.end = Math.max(s, e);
    f.side = side(f.side);
  }
  for (const b of Object.values(d.builtins ?? {})) {
    if (b.wallId !== drop.id) continue;
    b.wallId = keep.id;
    if (b.side) b.side = side(b.side);
  }
  if (d.surfaces) {
    for (const s of SIDES) {
      const m = d.surfaces[surfaceKey(drop.id, s)];
      const key = surfaceKey(keep.id, side(s));
      if (m !== undefined && d.surfaces[key] === undefined) d.surfaces[key] = m;
    }
  }
  for (const c of Object.values(d.ceilings ?? {})) {
    if (c.walls.includes(drop.id) && !c.walls.includes(keep.id)) c.walls.push(keep.id);
  }
  removeWall(d, drop.id);
}

// ---- The whole level -------------------------------------------------------------------------------

/** Where two walls cross, away from the ends of both; null if they do not. */
function crossing(w: Wall, o: Wall): Vec2 | null {
  const r = sub(w.b, w.a);
  const s = sub(o.b, o.a);
  const den = cross(r, s);
  const lw = Math.hypot(r.x, r.y);
  const lo = Math.hypot(s.x, s.y);
  if (Math.abs(den) < 1e-6 * lw * lo) return null; // parallel
  const q = sub(o.a, w.a);
  const t = cross(q, s) / den;
  const u = cross(q, r) / den;
  if (t * lw <= SNAP || (1 - t) * lw <= SNAP || u * lo <= SNAP || (1 - u) * lo <= SNAP) return null;
  return { x: w.a.x + r.x * t, y: w.a.y + r.y * t };
}

export interface TidyOptions {
  /**
   * Walls just drawn or just moved. Where one of them lies on top of a wall that was already
   * there, the wall that was already there is the one kept.
   */
  fresh?: Iterable<string>;
}

/**
 * Make the walls of a level a proper graph again (see the top of this file). Safe to run at any
 * time: on a clean plan it changes nothing. Returns whether anything was changed.
 */
export function tidyWalls(d: WallData, levelId: string, opts: TidyOptions = {}): boolean {
  let changed = false;
  const fresh = new Set(opts.fresh ?? []);
  /** Each piece -> the wall it was cut from, so a piece of a fresh wall is still fresh. */
  const origin = new Map<string, string>();
  const originOf = (id: string) => origin.get(id) ?? id;
  const cuts: Vec2[] = [];
  const split = (w: Wall, p: Vec2) => {
    const tail = splitWall(d, w, p);
    origin.set(tail.id, originOf(w.id));
    cuts.push({ ...p });
    changed = true;
    return tail;
  };

  // A wall with no length is nothing but trouble for the solver.
  for (const w of levelWalls(d, levelId)) {
    if (samePoint(w.a, w.b)) { removeWall(d, w.id); changed = true; }
  }

  // 1. Split walls where another wall's end touches them, and where two walls cross. A split makes
  // new ends, so this repeats until a whole pass finds nothing more to do.
  for (let pass = 0, again = true; again && pass < 50; pass++) {
    again = false;
    const walls = levelWalls(d, levelId);
    for (let i = 0; i < walls.length && walls.length < 20000; i++) {
      const w = walls[i];
      for (let j = 0; j < walls.length; j++) {
        const o = walls[j];
        if (o === w) continue;
        for (const p of [o.a, o.b]) {
          if (samePoint(p, w.a) || samePoint(p, w.b)) continue;
          const c = closestOnSegment(p, w.a, w.b);
          if (c.distance > SNAP || c.t <= 0 || c.t >= 1) continue;
          walls.push(split(w, p));
          again = true;
        }
        const x = crossing(w, o);
        if (x) {
          walls.push(split(w, x), split(o, x));
          again = true;
        }
      }
    }
  }

  // 2. Of two walls between the same two corners, keep one.
  const openingsOn = (id: string) => Object.values(d.openings).filter((o) => o.wallId === id).length;
  const walls = levelWalls(d, levelId);
  const gone = new Set<string>();
  /** True when `a` is the one to keep. */
  const prefer = (a: Wall, b: Wall): boolean => {
    const fa = fresh.has(originOf(a.id));
    const fb = fresh.has(originOf(b.id));
    if (fa !== fb) return fb;
    // Otherwise (a plan damaged before this tidying existed): the wall with the door or window in it,
    // then the wall that stays over one that is new or to be hacked, then the thicker, then the older.
    const oa = openingsOn(a.id);
    const ob = openingsOn(b.id);
    if (oa !== ob) return oa > ob;
    const ea = phaseOf(a) === 'existing';
    const eb = phaseOf(b) === 'existing';
    if (ea !== eb) return ea;
    if (a.thickness !== b.thickness) return a.thickness > b.thickness;
    return walls.indexOf(a) < walls.indexOf(b);
  };
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const a = walls[i];
      const b = walls[j];
      if (gone.has(a.id)) break;
      if (gone.has(b.id) || !coexist(a, b)) continue;
      const twin = (samePoint(a.a, b.a) && samePoint(a.b, b.b)) || (samePoint(a.a, b.b) && samePoint(a.b, b.a));
      if (!twin) continue;
      // A wall drawn where one is to be hacked is its replacement: both stay, and the drawn one is new.
      const fa = fresh.has(originOf(a.id));
      const fb = fresh.has(originOf(b.id));
      if (fa !== fb && phaseOf(fa ? b : a) === 'demolish' && phaseOf(fa ? a : b) === 'existing') {
        (fa ? a : b).phase = 'new';
        changed = true;
        continue;
      }
      const [keep, drop] = prefer(a, b) ? [a, b] : [b, a];
      absorbDuplicate(d, keep, drop);
      gone.add(drop.id);
      changed = true;
    }
  }

  // 3. A wall that was cut only where the removed wall began or ended is one wall again.
  for (const p of cuts) healAt(d, p, levelId);
  return changed;
}

/** Tidy every level of a project. Returns whether anything was changed. */
export function tidyAllWalls(d: WallData & Pick<Project, 'levels'>): boolean {
  let changed = false;
  const levels = new Set([...d.levels.map((l) => l.id), ...Object.values(d.walls).map((w) => w.levelId)]);
  for (const id of levels) changed = tidyWalls(d, id, {}) || changed;
  return changed;
}

// ---- Moving a wall whose end sits on another wall -------------------------------------------------

/** A straight line an end of a moved wall stays on: a point on it and its direction. */
export interface Rail { p: Vec2; d: Vec2 }

/**
 * If the end `e` of wall `w` sits on a straight wall that carries on past it (the stem of a T),
 * the line of that wall. The stem's end slides along it when the stem is moved; the wall it stands
 * on stays where it is.
 */
export function railAt(d: WallData, w: Wall, e: Vec2): Rail | null {
  const wd = norm(sub(w.b, w.a));
  const notParallel = (u: Vec2) => Math.abs(cross(u, wd)) > 0.05;
  const others = levelWalls(d, w.levelId).filter((o) => o.id !== w.id);
  // Directions in which the other walls leave this corner.
  const out: Vec2[] = [];
  for (const o of others) {
    if (samePoint(o.a, e)) out.push(norm(sub(o.b, o.a)));
    else if (samePoint(o.b, e)) out.push(norm(sub(o.a, o.b)));
  }
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      if (dot(out[i], out[j]) < 0 && Math.abs(cross(out[i], out[j])) < 0.02 && notParallel(out[i])) return { p: { ...e }, d: out[i] };
    }
  }
  if (out.length) return null;
  // Not at a corner: the end may rest on the middle of a wall that was never split there.
  for (const o of others) {
    const c = closestOnSegment(e, o.a, o.b);
    const u = norm(sub(o.b, o.a));
    if (c.distance <= SNAP && c.t > 0 && c.t < 1 && notParallel(u)) return { p: { ...e }, d: u };
  }
  return null;
}
