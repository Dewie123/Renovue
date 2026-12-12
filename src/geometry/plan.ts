// Pure 2D plan analysis: wall junctions (mitred corners), wall footprints and faces, room detection.
import type { Opening, Project, Vec2, Wall } from '../model/types';
import {
  add, angleOf, closestOnSegment, cross, dist, dot, len, lineIntersect, mul, norm, perp, pointInPolygon,
  pointKey, polygonArea, polygonCentroid, sub,
} from './vec';
import earcut from 'earcut';

const NODE_TOL = 2; // mm: endpoints closer than this are joined

export interface WallEnd { left: Vec2; right: Vec2; node: Vec2; degree: number }

export interface WallSolved {
  wall: Wall;
  dir: Vec2; // unit a->b
  normal: Vec2; // left normal of dir
  length: number;
  startA: WallEnd; // corners at a, expressed relative to the wall's own left/right
  endB: WallEnd; // corners at b, expressed relative to the wall's own left/right
  footprint: Vec2[];
  /** Along-wall extent of the left (+normal) and right (−normal) faces, measured from a. */
  leftRange: [number, number];
  rightRange: [number, number];
  openings: Opening[];
}

interface Incidence { wall: Wall; atA: boolean; dirOut: Vec2; angle: number }

/** Snap a point to a grid of the node tolerance so coincident endpoints share a key. */
function nodeIndex(walls: Wall[]): Map<string, Incidence[]> {
  const nodes = new Map<string, Incidence[]>();
  const keyOf = (p: Vec2) => pointKey(p, NODE_TOL);
  for (const w of walls) {
    const d = norm(sub(w.b, w.a));
    if (len(sub(w.b, w.a)) < 1) continue;
    const ka = keyOf(w.a);
    const kb = keyOf(w.b);
    if (!nodes.has(ka)) nodes.set(ka, []);
    if (!nodes.has(kb)) nodes.set(kb, []);
    nodes.get(ka)!.push({ wall: w, atA: true, dirOut: d, angle: angleOf(d) });
    const nd = mul(d, -1);
    nodes.get(kb)!.push({ wall: w, atA: false, dirOut: nd, angle: angleOf(nd) });
  }
  for (const list of nodes.values()) list.sort((p, q) => p.angle - q.angle);
  return nodes;
}

/**
 * Corners at a node, using each incidence's outgoing direction. "left" is on +perp(dirOut).
 * Wall i's left line meets the next wall's (by increasing angle) right line.
 */
function solveNode(list: Incidence[], node: Vec2): Map<Incidence, { left: Vec2; right: Vec2 }> {
  const out = new Map<Incidence, { left: Vec2; right: Vec2 }>();
  const n = list.length;
  const half = (w: Wall) => w.thickness / 2;
  const square = (inc: Incidence) => ({
    left: add(node, mul(perp(inc.dirOut), half(inc.wall))),
    right: add(node, mul(perp(inc.dirOut), -half(inc.wall))),
  });
  if (n === 1) {
    out.set(list[0], square(list[0]));
    return out;
  }
  for (const inc of list) out.set(inc, square(inc));
  for (let i = 0; i < n; i++) {
    const a = list[i];
    const b = list[(i + 1) % n];
    // Left side of a (towards increasing angle) meets right side of b.
    const pa = add(node, mul(perp(a.dirOut), half(a.wall)));
    const pb = add(node, mul(perp(b.dirOut), -half(b.wall)));
    // Both the inside and the outside corner of a junction are the intersection of the two offset
    // lines. Parallel runs (straight continuation) and very acute mitres keep square ends.
    const p = lineIntersect(pa, a.dirOut, pb, b.dirOut);
    const maxT = Math.max(a.wall.thickness, b.wall.thickness);
    if (p && dist(p, node) <= maxT * 4) {
      out.get(a)!.left = p;
      out.get(b)!.right = p;
    }
  }
  return out;
}

export interface PlanSolution {
  walls: Map<string, WallSolved>;
  nodes: { point: Vec2; degree: number }[];
}

/** Which walls exist in a view: after the renovation (default) or before it. */
export type PhaseView = 'proposed' | 'existing';
const inPhase = (w: Wall, view: PhaseView) => (view === 'existing' ? w.phase !== 'new' : w.phase !== 'demolish');

export function solvePlan(project: Project, levelId?: string, view: PhaseView = 'proposed'): PlanSolution {
  const walls = Object.values(project.walls).filter((w) => !levelId || w.levelId === levelId);
  const visible = walls.filter((w) => inPhase(w, view));
  const nodes = nodeIndex(visible);
  const corners = new Map<string, { a?: WallEnd; b?: WallEnd }>();
  const nodeList: PlanSolution['nodes'] = [];
  for (const list of nodes.values()) {
    const inc0 = list[0];
    const point = inc0.atA ? inc0.wall.a : inc0.wall.b;
    nodeList.push({ point, degree: list.length });
    const solved = solveNode(list, point);
    for (const inc of list) {
      const c = solved.get(inc)!;
      const entry = corners.get(inc.wall.id) ?? {};
      const end: WallEnd = { left: c.left, right: c.right, node: point, degree: list.length };
      if (inc.atA) entry.a = end;
      else entry.b = end;
      corners.set(inc.wall.id, entry);
    }
  }

  const openingsByWall = new Map<string, Opening[]>();
  for (const o of Object.values(project.openings)) {
    if (!openingsByWall.has(o.wallId)) openingsByWall.set(o.wallId, []);
    openingsByWall.get(o.wallId)!.push(o);
  }

  const result = new Map<string, WallSolved>();
  for (const w of visible) {
    const c = corners.get(w.id);
    if (!c?.a || !c?.b) continue;
    const dir = norm(sub(w.b, w.a));
    const normal = perp(dir);
    const length = dist(w.a, w.b);
    // At a, outgoing dir == dir: left/right match the wall's own sides.
    const startA: WallEnd = c.a;
    // At b, outgoing dir == −dir: incidence-left is the wall's right side.
    const endB: WallEnd = { left: c.b.right, right: c.b.left, node: c.b.node, degree: c.b.degree };
    const along = (p: Vec2) => dot(sub(p, w.a), dir);
    const leftRange: [number, number] = [along(startA.left), along(endB.left)];
    const rightRange: [number, number] = [along(startA.right), along(endB.right)];
    const footprint: Vec2[] = [startA.right, endB.right];
    if (endB.degree >= 3) footprint.push(endB.node);
    footprint.push(endB.left, startA.left);
    if (startA.degree >= 3) footprint.push(startA.node);
    const ops = (openingsByWall.get(w.id) ?? []).slice().sort((p, q) => p.offset - q.offset);
    result.set(w.id, { wall: w, dir, normal, length, startA, endB, footprint, leftRange, rightRange, openings: ops });
  }
  return { walls: result, nodes: nodeList };
}

// ---------------------------------------------------------------------------------------------
// Room detection: faces of the planar wall-centreline graph.

export interface RoomOutline {
  /** Centreline polygon of the face (counter-clockwise in the math frame). */
  centre: Vec2[];
  /** Finished inner polygon: each edge offset inwards by half of its wall's thickness. */
  inner: Vec2[];
  /** Wall id for each centre edge i -> i+1. */
  edgeWalls: string[];
  areaM2: number;
  perimeterM: number;
}

interface HalfEdge { from: string; to: string; wallId: string; angle: number; used: boolean }

export function findFaces(project: Project, levelId?: string, view: PhaseView = 'proposed'): RoomOutline[] {
  const walls = Object.values(project.walls).filter(
    (w) => (!levelId || w.levelId === levelId) && inPhase(w, view) && dist(w.a, w.b) > 1,
  );
  const pts = new Map<string, Vec2>();
  const out = new Map<string, HalfEdge[]>();
  const key = (p: Vec2) => pointKey(p, NODE_TOL);
  const halfEdges: HalfEdge[] = [];
  // The walk below needs one wall between any two corners. A second one (walls drawn on top of each
  // other, which wallGraph.ts now prevents but older files and half-finished drags can still have)
  // is left out, so the rooms beside it are still found.
  const seen = new Set<string>();
  for (const w of walls) {
    const ka = key(w.a);
    const kb = key(w.b);
    if (ka === kb) continue;
    const pair = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    pts.set(ka, w.a);
    pts.set(kb, w.b);
    const e1: HalfEdge = { from: ka, to: kb, wallId: w.id, angle: angleOf(sub(w.b, w.a)), used: false };
    const e2: HalfEdge = { from: kb, to: ka, wallId: w.id, angle: angleOf(sub(w.a, w.b)), used: false };
    halfEdges.push(e1, e2);
    if (!out.has(ka)) out.set(ka, []);
    if (!out.has(kb)) out.set(kb, []);
    out.get(ka)!.push(e1);
    out.get(kb)!.push(e2);
  }
  for (const list of out.values()) list.sort((a, b) => a.angle - b.angle);

  const faces: RoomOutline[] = [];
  const wallById = new Map(walls.map((w) => [w.id, w]));
  for (const start of halfEdges) {
    if (start.used) continue;
    const cycle: HalfEdge[] = [];
    let e: HalfEdge | undefined = start;
    let guard = 0;
    while (e && !e.used && guard++ < 10000) {
      e.used = true;
      cycle.push(e);
      // At e.to, take the next edge clockwise from the reverse direction: walking keeps the face on the left.
      const list: HalfEdge[] = out.get(e.to) ?? [];
      const back = angleOf(sub(pts.get(e.from)!, pts.get(e.to)!));
      let best: HalfEdge | undefined;
      let bestDelta = Infinity;
      for (const cand of list) {
        if (cand.to === e.from && list.length > 1 && cand.wallId === e.wallId) continue;
        // Smallest positive clockwise turn from the back direction == largest CCW angle below it.
        let delta = back - cand.angle;
        while (delta <= 1e-9) delta += Math.PI * 2;
        if (delta < bestDelta) {
          bestDelta = delta;
          best = cand;
        }
      }
      if (!best) {
        // Dead end: turn back along the same wall.
        best = list.find((c) => c.to === e!.from);
      }
      e = best;
      if (e === start) break;
    }
    if (cycle.length < 3 || e !== start) continue;
    const centre = cycle.map((h) => pts.get(h.from)!);
    const area = polygonArea(centre);
    if (area <= 1) continue; // outer face (clockwise) or degenerate
    const edgeWalls = cycle.map((h) => h.wallId);
    const inner = offsetInwards(centre, edgeWalls.map((id) => (wallById.get(id)?.thickness ?? 0) / 2));
    const innerArea = Math.abs(polygonArea(inner));
    let perimeter = 0;
    for (let i = 0; i < inner.length; i++) perimeter += dist(inner[i], inner[(i + 1) % inner.length]);
    faces.push({ centre, inner, edgeWalls, areaM2: innerArea / 1e6, perimeterM: perimeter / 1000 });
  }
  return faces;
}

/** Offset a CCW polygon inwards with per-edge distances (mitred). */
export function offsetInwards(poly: Vec2[], dists: number[]): Vec2[] {
  const n = poly.length;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const d = norm(sub(q, p));
    const inward = perp(d); // CCW polygon: interior is on the left
    return { p: add(p, mul(inward, dists[i])), d };
  });
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const cur = lines[i];
    const x = lineIntersect(prev.p, prev.d, cur.p, cur.d);
    out.push(x && Math.abs(cross(prev.d, cur.d)) > 1e-6 ? x : cur.p);
  }
  return out;
}

/**
 * A point well inside a polygon (its centroid can lie outside an L-shaped room): the centroid of
 * its largest triangle that is not inside any of the `avoid` polygons.
 */
export function interiorPoint(poly: Vec2[], avoid: Vec2[][] = []): Vec2 {
  const ok = (p: Vec2) => pointInPolygon(p, poly) && !avoid.some((a) => pointInPolygon(p, a));
  const c = polygonCentroid(poly);
  if (poly.length < 3) return c;
  const idx = earcut(poly.flatMap((p) => [p.x, p.y]));
  const tris: { c: Vec2; area: number }[] = [];
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const [p, q, r] = [poly[idx[i]], poly[idx[i + 1]], poly[idx[i + 2]]];
    tris.push({ c: { x: (p.x + q.x + r.x) / 3, y: (p.y + q.y + r.y) / 3 }, area: Math.abs(cross(sub(q, p), sub(r, p))) / 2 });
  }
  tris.sort((p, q) => q.area - p.area);
  if (ok(c) && !avoid.length) return c;
  for (const t of tris) if (ok(t.c)) return t.c;
  // Every triangle's centre is taken (a room with another standing free in the middle of it): look on a grid.
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const N = 24;
  for (let i = 1; i < N; i++) {
    for (let j = 1; j < N; j++) {
      const p = { x: x0 + ((x1 - x0) * i) / N, y: y0 + ((y1 - y0) * j) / N };
      if (ok(p)) return p;
    }
  }
  return tris[0]?.c ?? c;
}

/** The detected outline for a room: the smallest face whose centre polygon contains the seed. */
export function roomOutline(faces: RoomOutline[], seed: Vec2): RoomOutline | undefined {
  let best: RoomOutline | undefined;
  for (const f of faces) {
    if (!pointInPolygon(seed, f.centre)) continue;
    if (!best || f.areaM2 < best.areaM2) best = f;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Spaces with walls but no room: where the sun would otherwise fall straight in from above.

/** A patch of plan that has walls round it or beside it but no ceiling of its own. */
export interface OpenSpan { poly: Vec2[]; /** Top of the tallest wall there, mm. */ height: number }

/** Convex hull (Andrew's monotone chain). Fewer than three points, or all in a line: empty. */
function convexHull(points: Vec2[]): Vec2[] {
  const pts = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  const turn = (o: Vec2, a: Vec2, b: Vec2) => cross(sub(a, o), sub(b, o));
  const half = (list: Vec2[]) => {
    const h: Vec2[] = [];
    for (const p of list) {
      while (h.length >= 2 && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-6) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  const hull = [...half(pts), ...half(pts.reverse())];
  return hull.length >= 3 && Math.abs(polygonArea(hull)) > 1e4 ? hull : [];
}

/**
 * Only a named, enclosed room gets a ceiling. Everything else with walls would stand open to the
 * sky in 3D: an enclosed space nobody has named yet, and a room still being drawn, whose walls do
 * not close. These are the patches to roof over (invisibly) so that daylight still only comes in
 * through windows, doors and the gap in the walls:
 *   - each closed face that is no room's outline;
 *   - for each connected group of walls that are part of no closed face, the convex hull of the group.
 * `roomed` are the outlines that already have a ceiling.
 */
export function openSpans(project: Project, levelId: string, view: PhaseView, faces: RoomOutline[], roomed: Iterable<RoomOutline>): OpenSpan[] {
  const walls = Object.values(project.walls).filter((w) => w.levelId === levelId && inPhase(w, view) && dist(w.a, w.b) > 1);
  const byId = new Map(walls.map((w) => [w.id, w]));
  const has = new Set(roomed);
  const out: OpenSpan[] = [];
  const enclosing = new Set<string>();
  for (const f of faces) {
    for (const id of f.edgeWalls) enclosing.add(id);
    if (has.has(f)) continue;
    out.push({ poly: f.centre, height: Math.max(...f.edgeWalls.map((id) => byId.get(id)?.height ?? 0)) });
  }
  // Walls that close nothing, grouped by the corners they share.
  const loose = walls.filter((w) => !enclosing.has(w.id));
  const key = (p: Vec2) => pointKey(p, NODE_TOL);
  const group = new Map<string, string>(); // corner -> group representative (union-find)
  const find = (k: string): string => {
    let r = k;
    while (group.get(r) !== r) r = group.get(r)!;
    group.set(k, r);
    return r;
  };
  for (const w of loose) {
    for (const k of [key(w.a), key(w.b)]) if (!group.has(k)) group.set(k, k);
    group.set(find(key(w.a)), find(key(w.b)));
  }
  const groups = new Map<string, Wall[]>();
  for (const w of loose) {
    const g = find(key(w.a));
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(w);
  }
  for (const ws of groups.values()) {
    const poly = convexHull(ws.flatMap((w) => [w.a, w.b]));
    if (poly.length) out.push({ poly, height: Math.max(...ws.map((w) => w.height)) });
  }
  return out;
}

/** Which room (by id) lies on a given side of a wall, sampled just off the wall face. */
export function roomOnSide(
  ws: WallSolved, side: 'L' | 'R', roomPolys: { id: string; poly: Vec2[] }[],
): string | undefined {
  const mid = add(ws.wall.a, mul(ws.dir, ws.length / 2));
  const s = side === 'L' ? 1 : -1;
  const probe = add(mid, mul(ws.normal, s * (ws.wall.thickness / 2 + 30)));
  return roomPolys.find((r) => pointInPolygon(probe, r.poly))?.id;
}

/** Project a point onto the nearest wall within a tolerance. */
export function nearestWall(project: Project, p: Vec2, maxDist: number, levelId?: string) {
  let best: { wall: Wall; t: number; point: Vec2; distance: number } | undefined;
  for (const w of Object.values(project.walls)) {
    if (levelId && w.levelId !== levelId) continue;
    const c = closestOnSegment(p, w.a, w.b);
    if (c.distance <= Math.max(maxDist, w.thickness / 2) && (!best || c.distance < best.distance)) {
      best = { wall: w, ...c };
    }
  }
  return best;
}
