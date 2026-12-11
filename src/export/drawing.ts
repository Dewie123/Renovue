// Plan drawing as a list of layered 2D primitives in plan millimetres (x right, y DOWN).
// Both the DXF writer and the SVG renderer consume this, so the CAD file and the printed plan
// always show the same thing.
import type { Opening, Project, Vec2 } from '../model/types';
import { ELECTRICAL_PRESETS } from '../model/presets';
import { roomOnSide, type WallSolved } from '../geometry/plan';
import { add, mul, polygonCentroid } from '../geometry/vec';
import { analyseLevel, electricalPosition } from './common';
import { centreOf, footprint, isOverhead, planLabel } from '../model/builtins';
import { isLoose } from '../model/furniture';

export const LAYERS = ['WALLS', 'OPENINGS', 'ROOMS', 'CARPENTRY', 'FURNITURE', 'DIMENSIONS', 'ELECTRICAL', 'LIGHTS'] as const;
export type Layer = (typeof LAYERS)[number];

/** AutoCAD colour index per layer (DXF) — also used to pick print colours in SVG. */
export const LAYER_ACI: Record<Layer, number> = { WALLS: 7, OPENINGS: 4, ROOMS: 3, CARPENTRY: 30, FURNITURE: 8, DIMENSIONS: 1, ELECTRICAL: 6, LIGHTS: 2 };

export type Prim =
  | { t: 'poly'; layer: Layer; pts: Vec2[]; closed: boolean; role?: 'wall' | 'opening' | 'room' | 'carpentry' | 'overhead' }
  | { t: 'line'; layer: Layer; a: Vec2; b: Vec2; role?: 'thin' }
  | { t: 'circle'; layer: Layer; c: Vec2; r: number }
  /** Arc from `start` to `end` radians, increasing angle in plan coordinates (y down). */
  | { t: 'arc'; layer: Layer; c: Vec2; r: number; start: number; end: number }
  /** Centred text. `rot` is radians in plan coordinates (y down). */
  | { t: 'text'; layer: Layer; p: Vec2; text: string; h: number; rot: number; role?: 'room' | 'area' | 'dim' | 'symbol' | 'carpentry' };

export interface PlanDrawing {
  prims: Prim[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const at = (ws: WallSolved, u: number, n: number): Vec2 => add(add(ws.wall.a, mul(ws.dir, u)), mul(ws.normal, n));

/** Keep text upright: fold an angle into (-90°, 90°]. */
function readable(rad: number): number {
  let a = rad;
  while (a > Math.PI / 2 + 1e-6) a -= Math.PI;
  while (a <= -Math.PI / 2 + 1e-6) a += Math.PI;
  return a;
}

function openingPrims(ws: WallSolved, o: Opening): Prim[] {
  const out: Prim[] = [];
  const half = ws.wall.thickness / 2;
  const u0 = o.offset - o.width / 2;
  const u1 = o.offset + o.width / 2;
  out.push({ t: 'poly', layer: 'OPENINGS', closed: true, role: 'opening', pts: [at(ws, u0, -half), at(ws, u1, -half), at(ws, u1, half), at(ws, u0, half)] });
  if (o.kind === 'window') {
    out.push({ t: 'line', layer: 'OPENINGS', a: at(ws, u0, 0), b: at(ws, u1, 0), role: 'thin' });
    return out;
  }
  if (o.kind === 'opening') return out;
  const swing = (hingeU: number, otherU: number, width: number) => {
    const s = o.flipY ? -1 : 1;
    const hinge = at(ws, hingeU, s * half);
    const tip = add(hinge, mul(ws.normal, s * width));
    const jamb = at(ws, otherU, s * half);
    out.push({ t: 'line', layer: 'OPENINGS', a: hinge, b: tip });
    const a1 = Math.atan2(tip.y - hinge.y, tip.x - hinge.x);
    const a2 = Math.atan2(jamb.y - hinge.y, jamb.x - hinge.x);
    let d = a2 - a1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d <= -Math.PI) d += Math.PI * 2;
    out.push(d > 0 ? { t: 'arc', layer: 'OPENINGS', c: hinge, r: width, start: a1, end: a1 + d } : { t: 'arc', layer: 'OPENINGS', c: hinge, r: width, start: a2, end: a2 - d });
  };
  if (o.style === 'swing' || o.style === 'main') {
    if (o.flipX) swing(u1, u0, o.width);
    else swing(u0, u1, o.width);
  } else if (o.style === 'double') {
    swing(u0, o.offset, o.width / 2);
    swing(u1, o.offset, o.width / 2);
  } else {
    // Sliding / pocket / bi-fold: show the leaf line along the wall.
    out.push({ t: 'line', layer: 'OPENINGS', a: at(ws, u0, 0), b: at(ws, u1, 0), role: 'thin' });
  }
  return out;
}

export function buildPlanDrawing(project: Project, levelId: string): PlanDrawing {
  const lp = analyseLevel(project, levelId);
  const prims: Prim[] = [];
  const roomPolys = lp.rooms.map((r) => ({ id: r.room.id, poly: r.outline.centre }));

  // Rooms underneath everything else.
  for (const { room, outline } of lp.rooms) {
    prims.push({ t: 'poly', layer: 'ROOMS', pts: outline.inner, closed: true, role: 'room' });
    const c = polygonCentroid(outline.inner);
    // Centred ceiling lights are common: drop the label below any fitting sitting on the centroid.
    const clash = Object.values(project.lights).some(
      (l) => l.levelId === levelId && Math.abs(l.position.x - c.x) < 900 && Math.abs(l.position.y - c.y) < 450,
    );
    if (clash) c.y += 600;
    prims.push({ t: 'text', layer: 'ROOMS', p: { x: c.x, y: c.y - 120 }, text: room.name, h: 200, rot: 0, role: 'room' });
    prims.push({ t: 'text', layer: 'ROOMS', p: { x: c.x, y: c.y + 160 }, text: `${outline.areaM2.toFixed(2)} m²`, h: 150, rot: 0, role: 'area' });
  }

  // Carpentry and built-ins: footprints (dashed when hung above head height) with a short label.
  for (const b of Object.values(project.builtins ?? {})) {
    if (b.levelId !== levelId) continue;
    if (isLoose(b.kind)) {
      // Loose furniture goes on its own layer (a contractor can switch it off) as plain outlines;
      // small things standing on tables and shelves are left out.
      if (Math.max(b.width, b.depth) >= 350 && (b.elevation === 0 || isOverhead(b) || Math.max(b.width, b.depth) >= 800)) prims.push({ t: 'poly', layer: 'FURNITURE', pts: footprint(b), closed: true, role: isOverhead(b) ? 'overhead' : undefined });
      continue;
    }
    prims.push({ t: 'poly', layer: 'CARPENTRY', pts: footprint(b), closed: true, role: isOverhead(b) ? 'overhead' : 'carpentry' });
    const label = planLabel(b);
    if (label && Math.min(b.width, Math.max(b.depth, 300)) >= 300) {
      prims.push({ t: 'text', layer: 'CARPENTRY', p: centreOf(b), text: label, h: 90, rot: readable((b.rotation * Math.PI) / 180), role: 'carpentry' });
    }
  }

  for (const ws of lp.plan.walls.values()) {
    prims.push({ t: 'poly', layer: 'WALLS', pts: ws.footprint, closed: true, role: 'wall' });
  }
  for (const ws of lp.plan.walls.values()) for (const o of ws.openings) prims.push(...openingPrims(ws, o));

  // Aligned centreline dimensions, placed on the side without a room (outside) when there is one.
  for (const ws of lp.plan.walls.values()) {
    if (ws.length < 300) continue;
    const inL = roomOnSide(ws, 'L', roomPolys);
    const inR = roomOnSide(ws, 'R', roomPolys);
    const s = inL && !inR ? -1 : 1;
    const off = s * (ws.wall.thickness / 2 + 350);
    const face = s * (ws.wall.thickness / 2 + 50);
    const p0 = at(ws, 0, off);
    const p1 = at(ws, ws.length, off);
    prims.push({ t: 'line', layer: 'DIMENSIONS', a: p0, b: p1, role: 'thin' });
    prims.push({ t: 'line', layer: 'DIMENSIONS', a: at(ws, 0, face), b: at(ws, 0, off + s * 100), role: 'thin' });
    prims.push({ t: 'line', layer: 'DIMENSIONS', a: at(ws, ws.length, face), b: at(ws, ws.length, off + s * 100), role: 'thin' });
    // 45° ticks.
    const tick = add(mul(ws.dir, 60), mul(ws.normal, 60));
    for (const p of [p0, p1]) prims.push({ t: 'line', layer: 'DIMENSIONS', a: add(p, mul(tick, -1)), b: add(p, tick) });
    prims.push({
      t: 'text', layer: 'DIMENSIONS', p: at(ws, ws.length / 2, off + s * 110), text: String(Math.round(ws.length)), h: 130,
      rot: readable(Math.atan2(ws.dir.y, ws.dir.x)), role: 'dim',
    });
  }

  for (const l of Object.values(project.lights)) {
    if (l.levelId !== levelId) continue;
    if (l.end) {
      prims.push({ t: 'line', layer: 'LIGHTS', a: l.position, b: l.end });
      continue;
    }
    const r = Math.max(60, Math.min(250, l.size / 2));
    prims.push({ t: 'circle', layer: 'LIGHTS', c: l.position, r });
    const d = r * 0.7071;
    prims.push({ t: 'line', layer: 'LIGHTS', a: { x: l.position.x - d, y: l.position.y - d }, b: { x: l.position.x + d, y: l.position.y + d }, role: 'thin' });
    prims.push({ t: 'line', layer: 'LIGHTS', a: { x: l.position.x - d, y: l.position.y + d }, b: { x: l.position.x + d, y: l.position.y - d }, role: 'thin' });
  }

  // Points stacked at the same spot of a wall face (e.g. TV + socket + data) fan out away from it.
  const stack = new Map<string, number>();
  const points = Object.values(project.electrical)
    .filter((e) => e.levelId === levelId)
    .sort((a, b) => a.elevation - b.elevation);
  for (const e of points) {
    const k = e.wallId ? `${e.wallId}:${e.side}:${Math.round(e.offset / 200)}` : e.id;
    const i = stack.get(k) ?? 0;
    stack.set(k, i + 1);
    const p = electricalPosition(project, e, 140 + i * 240);
    if (!p) continue;
    prims.push({ t: 'circle', layer: 'ELECTRICAL', c: p, r: 110 });
    prims.push({ t: 'text', layer: 'ELECTRICAL', p, text: ELECTRICAL_PRESETS[e.kind]?.symbol ?? e.kind, h: 90, rot: 0, role: 'symbol' });
  }

  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const grow = (p: Vec2, r = 0) => {
    b.minX = Math.min(b.minX, p.x - r);
    b.minY = Math.min(b.minY, p.y - r);
    b.maxX = Math.max(b.maxX, p.x + r);
    b.maxY = Math.max(b.maxY, p.y + r);
  };
  for (const pr of prims) {
    if (pr.t === 'poly') pr.pts.forEach((p) => grow(p));
    else if (pr.t === 'line') {
      grow(pr.a);
      grow(pr.b);
    } else if (pr.t === 'circle' || pr.t === 'arc') grow(pr.c, pr.r);
    else grow(pr.p, pr.h);
  }
  if (!Number.isFinite(b.minX)) Object.assign(b, { minX: 0, minY: 0, maxX: 1000, maxY: 1000 });
  return { prims, bounds: b };
}
