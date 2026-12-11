// Renovation customisations in 3D: false ceilings (flat, perimeter, L-box, island, with cove
// LEDs), wall features (finish zones, timber slats, fluted panels, wainscot panelling, floating
// shelves, backlit LEDs), skirting, and window treatments (curtains, sheers, day-night, roller,
// zebra, venetian, vertical and roman blinds). Everything is real geometry at true size so it
// shades, casts shadows and is path traced like the rest of the home.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ceiling, Opening, Project, Vec2, WallFeature, WindowTreatment } from '../model/types';
import { offsetInwards, roomOnSide, type RoomOutline, type WallSolved } from './plan';
import { add, dist, dot, mul, norm, perp, pointInPolygon, polygonArea, sub } from './vec';
import { MeshBuilder } from './meshBuilder';
import { skirtingProfile } from './skirtingProfile';

const M = 0.001;
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

export interface CustomContext {
  project: Project;
  levelId: string;
  roomOutlines: Map<string, RoomOutline>;
  solved: Map<string, WallSolved>;
  matFor: (key: string, fallbackId: string) => THREE.Material;
  hideCeilings: boolean;
  cutHeight?: number;
}

type Info = { key: string; kind: 'ceiling' | 'feature' | 'skirting' | 'treatment'; id: string; label: string };

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, info: Info, shadows = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadows;
  m.receiveShadow = true;
  m.userData.surface = info;
  m.name = info.key;
  return m;
}

// ---------------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------------

/** Subtract intervals from [a, b]; returns the remaining pieces. */
export function subtractIntervals(a: number, b: number, cuts: [number, number][]): [number, number][] {
  let out: [number, number][] = [[a, b]];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [x0, x1] of out) {
      if (c1 <= x0 || c0 >= x1) next.push([x0, x1]);
      else {
        if (c0 > x0) next.push([x0, c0]);
        if (c1 < x1) next.push([c1, x1]);
      }
    }
    out = next;
  }
  return out.filter(([x0, x1]) => x1 - x0 > 1);
}

/** Rectangle [x0,x1]x[y0,y1] minus holes, as a set of disjoint rectangles (column decomposition). */
export function rectMinusRects(
  x0: number, x1: number, y0: number, y1: number, holes: { x0: number; x1: number; y0: number; y1: number }[],
): { x0: number; x1: number; y0: number; y1: number }[] {
  const xs = new Set([x0, x1]);
  for (const h of holes) {
    if (h.x0 > x0 && h.x0 < x1) xs.add(h.x0);
    if (h.x1 > x0 && h.x1 < x1) xs.add(h.x1);
  }
  const cols = [...xs].sort((a, b) => a - b);
  const out: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (let i = 0; i < cols.length - 1; i++) {
    const a = cols[i];
    const b = cols[i + 1];
    const mid = (a + b) / 2;
    const cuts = holes.filter((h) => h.x0 < mid && h.x1 > mid).map((h) => [h.y0, h.y1] as [number, number]);
    for (const [ya, yb] of subtractIntervals(y0, y1, cuts)) out.push({ x0: a, x1: b, y0: ya, y1: yb });
  }
  return out;
}

/**
 * Axis-aligned slab in a wall-local frame (x along wall, y up, z out of the face, mm), from the
 * plane z0 to z1. UVs are world-continuous in metres (u mirrored on the R side).
 */
function slab(b: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, uSign = 1) {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x * M, y * M, z * M);
  const zf = z1;
  const sz = Math.sign(z1 - z0) || 1;
  const uv = (x: number, y: number): [number, number] => [uSign * x * M, y * M];
  // Front.
  b.quad([V(x0, y0, zf), V(x1, y0, zf), V(x1, y1, zf), V(x0, y1, zf)], new THREE.Vector3(0, 0, sz), [uv(x0, y0), uv(x1, y0), uv(x1, y1), uv(x0, y1)]);
  const d = Math.abs(z1 - z0);
  if (d < 0.5) return;
  // Top, bottom, ends.
  b.quad([V(x0, y1, z0), V(x1, y1, z0), V(x1, y1, z1), V(x0, y1, z1)], UP, [uv(x0, 0), uv(x1, 0), uv(x1, d), uv(x0, d)]);
  b.quad([V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)], DOWN, [uv(x0, 0), uv(x1, 0), uv(x1, d), uv(x0, d)]);
  b.quad([V(x0, y0, z0), V(x0, y1, z0), V(x0, y1, z1), V(x0, y0, z1)], new THREE.Vector3(-1, 0, 0), [[0, y0 * M], [0, y1 * M], [d * M, y1 * M], [d * M, y0 * M]]);
  b.quad([V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), V(x1, y0, z1)], new THREE.Vector3(1, 0, 0), [[0, y0 * M], [0, y1 * M], [d * M, y1 * M], [d * M, y0 * M]]);
}

/** A group placed in the local frame of a wall: origin at wall.a on the centreline at floor level. */
function wallFrame(ws: WallSolved, floorOffset: number) {
  const g = new THREE.Group();
  g.position.set(ws.wall.a.x * M, floorOffset * M, ws.wall.a.y * M);
  g.rotation.y = -Math.atan2(ws.dir.y, ws.dir.x);
  return g;
}

function roomPolys(ctx: CustomContext) {
  return [...ctx.roomOutlines.entries()].map(([id, o]) => ({ id, poly: o.centre }));
}

function floorOffsetOnSide(ctx: CustomContext, ws: WallSolved, side: 'L' | 'R') {
  const id = roomOnSide(ws, side, roomPolys(ctx));
  return id ? ctx.project.rooms[id]?.floorOffset ?? 0 : 0;
}

/** Opening rectangles on a wall in wall-local mm (x from wall.a, y above floor). */
function openingRects(ws: WallSolved, margin = 0) {
  return ws.openings.map((o) => ({
    x0: o.offset - o.width / 2 - margin, x1: o.offset + o.width / 2 + margin, y0: o.sill - (o.sill > 0 ? margin : 0), y1: o.sill + o.height + margin,
  }));
}

// ---------------------------------------------------------------------------------------------
// False ceilings
// ---------------------------------------------------------------------------------------------

export interface CeilingGeom {
  c: Ceiling;
  inner: Vec2[];
  /** Offset polygon: inner edge of the band (perimeter/lbox) or the island outline. */
  J: Vec2[];
  dists: number[];
  floor: number;
  slab: number;
  h: number;
}

export function ceilingGeom(project: Project, roomOutlines: Map<string, RoomOutline>, c: Ceiling): CeilingGeom | null {
  const o = roomOutlines.get(c.roomId);
  const room = project.rooms[c.roomId];
  if (!o || !room) return null;
  const inner = o.inner;
  const n = inner.length;
  // Keep the band sensible for the room size.
  let minSpan = Infinity;
  for (let i = 0; i < n; i++) minSpan = Math.min(minSpan, dist(inner[i], inner[(i + 1) % n]));
  const band = Math.max(100, Math.min(c.band, minSpan / 2 - 150));
  const dists = inner.map((_, i) => {
    if (c.kind === 'flat') return 0;
    if (c.kind === 'lbox') return c.walls.includes(o.edgeWalls[i]) ? band : 0;
    return band;
  });
  const J = offsetInwards(inner, dists);
  if (c.kind !== 'flat' && Math.sign(polygonArea(J)) !== Math.sign(polygonArea(inner))) return null;
  const h = Math.min(c.height, room.ceilingHeight - 50);
  return { c, inner, J, dists, floor: room.floorOffset, slab: room.ceilingHeight, h };
}

/** Height of the ceiling surface over a plan point (false ceilings included), mm above floor. */
export function ceilingHeightAt(project: Project, roomOutlines: Map<string, RoomOutline>, p: Vec2): number | undefined {
  for (const [id, o] of roomOutlines) {
    if (!pointInPolygon(p, o.centre)) continue;
    const room = project.rooms[id];
    const c = Object.values(project.ceilings).find((x) => x.roomId === id);
    if (!c) return room.ceilingHeight;
    const g = ceilingGeom(project, roomOutlines, c);
    if (!g) return room.ceilingHeight;
    if (c.kind === 'flat') return g.h;
    const inJ = pointInPolygon(p, g.J);
    if (c.kind === 'island') return inJ ? g.h : room.ceilingHeight;
    return inJ ? room.ceilingHeight : g.h;
  }
  return undefined;
}

export function buildCeilings(ctx: CustomContext, group: THREE.Group) {
  if (ctx.hideCeilings || ctx.cutHeight !== undefined) return;
  for (const c of Object.values(ctx.project.ceilings)) {
    const g = ceilingGeom(ctx.project, ctx.roomOutlines, c);
    if (!g) continue;
    const room = ctx.project.rooms[c.roomId];
    const info: Info = { key: `ceiling:${c.id}`, kind: 'ceiling', id: c.id, label: `${room.name} false ceiling` };
    const b = new MeshBuilder();
    const P3 = (p: Vec2, y: number) => new THREE.Vector3(p.x * M, (g.floor + y) * M, p.y * M);
    const uvP = (p: Vec2): [number, number] => [p.x * M, p.y * M];
    const quadPoly = (pts: Vec2[], y: number, normal: THREE.Vector3) =>
      b.polygon(pts.map((p) => [p.x, p.y] as [number, number]), [], (u, v) => P3({ x: u, y: v }, y), normal, (u, v) => uvP({ x: u, y: v }));
    const vert = (p0: Vec2, p1: Vec2, y0: number, y1: number, inward: Vec2, sign: 1 | -1) => {
      const nrm = new THREE.Vector3(inward.x * sign, 0, inward.y * sign);
      const L = dist(p0, p1) * M;
      b.quad([P3(p0, y0), P3(p1, y0), P3(p1, y1), P3(p0, y1)], nrm, [[0, y0 * M], [L, y0 * M], [L, y1 * M], [0, y1 * M]]);
    };
    const n = g.inner.length;
    if (c.kind === 'flat') {
      quadPoly(g.inner, g.h, DOWN);
    } else if (c.kind === 'island') {
      quadPoly(g.J, g.h, DOWN);
      const top = c.cove ? g.h + c.coveLip : g.slab;
      for (let i = 0; i < n; i++) {
        const p0 = g.J[i];
        const p1 = g.J[(i + 1) % n];
        const inward = perp(norm(sub(p1, p0)));
        vert(p0, p1, g.h, top, inward, -1); // island sides face out into the room
      }
      if (c.cove) quadPoly(g.J, top, UP);
    } else {
      for (let i = 0; i < n; i++) {
        if (g.dists[i] <= 0) continue;
        const q = [g.inner[i], g.inner[(i + 1) % n], g.J[(i + 1) % n], g.J[i]];
        quadPoly(q, g.h, DOWN);
        if (c.cove) quadPoly(q, g.h + 12, UP);
        const p0 = g.J[i];
        const p1 = g.J[(i + 1) % n];
        const inward = perp(norm(sub(p1, p0)));
        if (c.cove) {
          vert(p0, p1, g.h, g.h + c.coveLip, inward, 1);
          vert(p0, p1, g.h, g.h + c.coveLip, inward, -1);
        } else {
          vert(p0, p1, g.h, g.slab, inward, 1);
        }
      }
    }
    if (b.empty()) continue;
    const m = mesh(b.geometry(), ctx.matFor(info.key, c.materialId), info);
    m.userData.falseCeiling = true;
    group.add(m);
  }
}

// ---------------------------------------------------------------------------------------------
// LED strips (cove lighting, backlit features): plain data, turned into lights by the renderer.
// ---------------------------------------------------------------------------------------------

export interface StripLight {
  id: string;
  /** End points in three.js metres. */
  a: [number, number, number];
  b: [number, number, number];
  /** Unit vector the strip emits towards. */
  facing: [number, number, number];
  lumens: number;
  cct: number;
}

export function stripLights(project: Project, levelId: string, roomOutlines: Map<string, RoomOutline>, solved: Map<string, WallSolved>): StripLight[] {
  const out: StripLight[] = [];
  const v3 = (p: Vec2, y: number): [number, number, number] => [p.x * M, y * M, p.y * M];
  for (const c of Object.values(project.ceilings)) {
    if (!c.cove || !c.coveOn || c.coveLumensPerM <= 0 || c.kind === 'flat') continue;
    const g = ceilingGeom(project, roomOutlines, c);
    if (!g) continue;
    const n = g.J.length;
    for (let i = 0; i < n; i++) {
      if (c.kind !== 'island' && g.dists[i] <= 0) continue;
      const p0 = g.J[i];
      const p1 = g.J[(i + 1) % n];
      const d = norm(sub(p1, p0));
      const inward = perp(d);
      const L = dist(p0, p1);
      if (L < 200) continue;
      // Perimeter / L-box: the strip sits on the band behind the lip, washing up and towards the wall.
      // Island: on top of the island, just in from its edge, washing up and outwards.
      const out2 = c.kind === 'island' ? mul(inward, 60) : mul(inward, -50);
      const s0 = add(add(p0, mul(d, 50)), out2);
      const s1 = add(add(p1, mul(d, -50)), out2);
      const y = g.floor + (c.kind === 'island' ? g.h + c.coveLip + 10 : g.h + 30);
      const tilt = c.kind === 'island' ? mul(inward, -0.5) : mul(inward, -0.5);
      const f = new THREE.Vector3(tilt.x, 1, tilt.y).normalize();
      out.push({ id: `${c.id}:${i}`, a: v3(s0, y), b: v3(s1, y), facing: [f.x, f.y, f.z], lumens: (c.coveLumensPerM * (L - 100)) / 1000, cct: c.coveCct });
    }
  }
  for (const f of Object.values(project.features)) {
    if (f.ledLumensPerM <= 0) continue;
    const ws = solved.get(f.wallId);
    if (!ws || ws.wall.levelId !== levelId) continue;
    const s = f.side === 'L' ? 1 : -1;
    const nrm = mul(ws.normal, s);
    const off = ws.wall.thickness / 2 + f.depth + 25;
    const pa = add(add(ws.wall.a, mul(ws.dir, f.start + 30)), mul(nrm, off));
    const pb = add(add(ws.wall.a, mul(ws.dir, f.end - 30)), mul(nrm, off));
    const id = roomOnSide(ws, f.side, [...roomOutlines.entries()].map(([rid, o]) => ({ id: rid, poly: o.centre })));
    const fo = id ? project.rooms[id].floorOffset : 0;
    const dir = new THREE.Vector3(-nrm.x * 0.4, -1, -nrm.y * 0.4).normalize();
    out.push({ id: `feature:${f.id}`, a: v3(pa, fo + f.top - 15), b: v3(pb, fo + f.top - 15), facing: [dir.x, dir.y, dir.z], lumens: (f.ledLumensPerM * Math.max(0, f.end - f.start - 60)) / 1000, cct: f.ledCct });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Wall features
// ---------------------------------------------------------------------------------------------

export function buildFeatures(ctx: CustomContext, group: THREE.Group) {
  for (const f of Object.values(ctx.project.features)) {
    const ws = ctx.solved.get(f.wallId);
    if (!ws) continue;
    const top = ctx.cutHeight !== undefined ? Math.min(f.top, ctx.cutHeight) : f.top;
    if (top <= f.bottom) continue;
    group.add(buildFeature(ctx, ws, { ...f, top }));
  }
}

function buildFeature(ctx: CustomContext, ws: WallSolved, f: WallFeature): THREE.Group {
  const s = f.side === 'L' ? 1 : -1;
  const g = wallFrame(ws, floorOffsetOnSide(ctx, ws, f.side));
  const range = f.side === 'L' ? ws.leftRange : ws.rightRange;
  const x0 = Math.max(f.start, range[0]);
  const x1 = Math.min(f.end, range[1]);
  if (x1 - x0 < 5) return g;
  const face = ws.wall.thickness / 2;
  const z = (d: number) => s * (face + d);
  const holes = openingRects(ws, 10);
  const info: Info = { key: `feature:${f.id}`, kind: 'feature', id: f.id, label: f.label || `${f.kind} feature` };
  const mat = ctx.matFor(info.key, f.materialId);
  const back = new MeshBuilder();
  const main = new MeshBuilder();
  const depth = Math.max(f.depth, 2);
  const rects = rectMinusRects(x0, x1, f.bottom, f.top, holes);

  switch (f.kind) {
    case 'finish':
      for (const r of rects) slab(main, r.x0, r.x1, r.y0, r.y1, z(0), z(depth), s);
      break;
    case 'slats': {
      // Backing (felt or paint) behind the slats.
      for (const r of rects) slab(back, r.x0, r.x1, r.y0, r.y1, z(0), z(3), s);
      const pitch = f.module + f.gap;
      for (let x = x0 + f.gap / 2; x + f.module <= x1 + 0.5; x += pitch) {
        const cuts = holes.filter((h) => h.x0 < x + f.module && h.x1 > x).map((h) => [h.y0, h.y1] as [number, number]);
        for (const [ya, yb] of subtractIntervals(f.bottom, f.top, cuts)) slab(main, x, x + f.module, ya, yb, z(3), z(3 + depth), s);
      }
      break;
    }
    case 'fluted': {
      for (const r of rects) slab(main, r.x0, r.x1, r.y0, r.y1, z(0), z(6), s);
      const R = f.module / 2;
      const segs = 10;
      for (let cx = x0 + R; cx + R <= x1 + 0.5; cx += f.module) {
        const cuts = holes.filter((h) => h.x0 < cx + R && h.x1 > cx - R).map((h) => [h.y0, h.y1] as [number, number]);
        for (const [ya, yb] of subtractIntervals(f.bottom, f.top, cuts)) {
          for (let k = 0; k < segs; k++) {
            const t0 = -Math.PI / 2 + (Math.PI * k) / segs;
            const t1 = -Math.PI / 2 + (Math.PI * (k + 1)) / segs;
            const xa = cx + R * Math.sin(t0);
            const xb = cx + R * Math.sin(t1);
            const za = z(6 + R * Math.cos(t0) * Math.min(1, depth / R));
            const zb = z(6 + R * Math.cos(t1) * Math.min(1, depth / R));
            const tm = (t0 + t1) / 2;
            const nrm = new THREE.Vector3(Math.sin(tm), 0, s * Math.cos(tm)).normalize();
            const V = (x: number, y: number, zz: number) => new THREE.Vector3(x * M, y * M, zz * M);
            main.quad([V(xa, ya, za), V(xb, ya, zb), V(xb, yb, zb), V(xa, yb, za)], nrm, [[s * xa * M, ya * M], [s * xb * M, ya * M], [s * xb * M, yb * M], [s * xa * M, yb * M]]);
          }
        }
      }
      break;
    }
    case 'panelled': {
      for (const r of rects) slab(main, r.x0, r.x1, r.y0, r.y1, z(0), z(3), s);
      const mw = 30;
      const md = Math.max(8, depth);
      const railH = 45;
      const bodyTop = f.top - railH;
      // Top rail (dado / cap).
      for (const r of rectMinusRects(x0, x1, bodyTop, f.top, holes)) slab(main, r.x0, r.x1, r.y0, r.y1, z(3), z(3 + md + 6), s);
      const cw = (x1 - x0) / f.panelsX;
      const ch = (bodyTop - f.bottom) / f.panelsY;
      const inset = Math.min(70, cw / 6, ch / 6);
      for (let i = 0; i < f.panelsX; i++) {
        for (let j = 0; j < f.panelsY; j++) {
          const a0 = x0 + i * cw + inset;
          const a1 = x0 + (i + 1) * cw - inset;
          const b0 = f.bottom + j * ch + inset;
          const b1 = f.bottom + (j + 1) * ch - inset;
          if (holes.some((h) => h.x0 < a1 && h.x1 > a0 && h.y0 < b1 && h.y1 > b0)) continue;
          slab(main, a0, a1, b0, b0 + mw, z(3), z(3 + md), s);
          slab(main, a0, a1, b1 - mw, b1, z(3), z(3 + md), s);
          slab(main, a0, a0 + mw, b0 + mw, b1 - mw, z(3), z(3 + md), s);
          slab(main, a1 - mw, a1, b0 + mw, b1 - mw, z(3), z(3 + md), s);
        }
      }
      break;
    }
    case 'shelf': {
      const t = Math.max(18, f.module);
      for (const r of rectMinusRects(x0, x1, f.bottom, f.bottom + t, holes)) slab(main, r.x0, r.x1, r.y0, r.y1, z(0), z(Math.max(depth, 120)), s);
      break;
    }
  }
  if (!back.empty()) g.add(mesh(back.geometry(), ctx.matFor(`${info.key}:back`, f.backMaterialId ?? 'felt-black'), info));
  if (!main.empty()) g.add(mesh(main.geometry(), mat, info));
  return g;
}

// ---------------------------------------------------------------------------------------------
// Skirting
// ---------------------------------------------------------------------------------------------

export function buildSkirting(ctx: CustomContext, group: THREE.Group) {
  for (const [roomId, o] of ctx.roomOutlines) {
    const room = ctx.project.rooms[roomId];
    const sk = room?.skirting;
    if (!sk || sk.height <= 0) continue;
    const b = new MeshBuilder();
    const n = o.inner.length;
    const y0 = room.floorOffset;
    const d = Math.max(5, sk.depth);
    for (let i = 0; i < n; i++) {
      const p0 = o.inner[i];
      const p1 = o.inner[(i + 1) % n];
      const L = dist(p0, p1);
      if (L < 20) continue;
      const e = norm(sub(p1, p0));
      const inward = perp(e);
      const ws = ctx.solved.get(o.edgeWalls[i]);
      const cuts: [number, number][] = [];
      for (const op of ws?.openings ?? []) {
        if (op.sill > 20) continue;
        const c = add(ws!.wall.a, mul(ws!.dir, op.offset));
        const t = dot(sub(c, p0), e);
        cuts.push([t - op.width / 2, t + op.width / 2]);
      }
      for (const [t0, t1] of subtractIntervals(0, L, cuts)) {
        const a = add(p0, mul(e, t0));
        const bb = add(p0, mul(e, t1));
        const V = (p: Vec2, y: number) => new THREE.Vector3(p.x * M, y * M, p.y * M);
        // The face is swept along the wall as a profile: points (distance out from the wall, height).
        const prof = skirtingProfile(sk.profile ?? 'flat', d, sk.height);
        let run = 0;
        for (let k = 0; k + 1 < prof.length; k++) {
          const [o0, h0] = prof[k];
          const [o1, h1] = prof[k + 1];
          const seg = Math.hypot(o1 - o0, h1 - h0);
          if (seg < 1e-6) continue;
          // Outward normal of this strip: the profile runs up the face, so it is its left-hand side.
          const no = (h1 - h0) / seg;
          const nu = -(o1 - o0) / seg;
          const nrm = new THREE.Vector3(inward.x * no, nu, inward.y * no);
          const q = (t: Vec2, o: number, h: number) => V(add(t, mul(inward, o)), y0 + h);
          b.quad([q(a, o0, h0), q(bb, o0, h0), q(bb, o1, h1), q(a, o1, h1)], nrm,
            [[t0 * M, run * M], [t1 * M, run * M], [t1 * M, (run + seg) * M], [t0 * M, (run + seg) * M]]);
          run += seg;
        }
        const nE = new THREE.Vector3(-e.x, 0, -e.y);
        // End caps in the shape of the profile (seen where a board stops at a doorway).
        const outline: [number, number][] = [[0, 0], ...prof];
        for (const [end, nrm] of [[a, nE], [bb, nE.clone().negate()]] as const) {
          b.polygon(outline, [], (o, h) => V(add(end, mul(inward, o)), y0 + h), nrm, (o, h) => [o * M, h * M]);
        }
      }
    }
    if (b.empty()) continue;
    const info: Info = { key: `room:${roomId}:skirting`, kind: 'skirting', id: roomId, label: `${room.name} skirting` };
    group.add(mesh(b.geometry(), ctx.matFor(info.key, sk.materialId), info, false));
  }
}

// ---------------------------------------------------------------------------------------------
// Window treatments
// ---------------------------------------------------------------------------------------------

/** A pleated (ripple-fold) fabric panel centred on x, hanging from yTop to yBot, at depth z. */
function pleated(width: number, height: number, open: number): THREE.BufferGeometry {
  const folds = Math.max(2, Math.round(width / 0.11));
  const geo = new THREE.PlaneGeometry(width, height, folds * 8, 2);
  const amp = 0.022 + 0.03 * open;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    pos.setZ(i, amp * Math.sin(((x + width / 2) / width) * folds * Math.PI * 2));
  }
  geo.computeVertexNormals();
  return geo;
}

function treatmentSide(ctx: CustomContext, ws: WallSolved, t: WindowTreatment): 'L' | 'R' {
  if (t.side !== 'auto') return t.side;
  const polys = roomPolys(ctx);
  if (roomOnSide(ws, 'L', polys)) return 'L';
  if (roomOnSide(ws, 'R', polys)) return 'R';
  return 'L';
}

export function buildTreatments(ctx: CustomContext, group: THREE.Group) {
  for (const t of Object.values(ctx.project.treatments)) {
    const o = ctx.project.openings[t.openingId];
    const ws = o ? ctx.solved.get(o.wallId) : undefined;
    if (!o || !ws) continue;
    group.add(buildTreatment(ctx, ws, o, t));
  }
}

function buildTreatment(ctx: CustomContext, ws: WallSolved, o: Opening, t: WindowTreatment): THREE.Group {
  const side = treatmentSide(ctx, ws, t);
  const s = side === 'L' ? 1 : -1;
  const fo = floorOffsetOnSide(ctx, ws, side);
  const g = wallFrame(ws, fo);
  const inner = new THREE.Group();
  inner.position.x = o.offset * M;
  if (s < 0) inner.rotation.y = Math.PI; // build facing +z, flip for the R side
  g.add(inner);
  const T = ws.wall.thickness * M;
  const face = T / 2;
  const info: Info = { key: `treatment:${t.id}`, kind: 'treatment', id: t.id, label: `${t.kind} (${o.kind})` };
  const mat = ctx.matFor(info.key, t.materialId);
  const sheer = ctx.matFor(`${info.key}:sheer`, t.sheerMaterialId);
  const hw = ctx.matFor('treatment:hardware', 'frame-white');
  const add3 = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, shadows = true) => {
    const me = mesh(geo, m, info, shadows);
    me.position.set(x, y, z);
    inner.add(me);
    return me;
  };

  const isCurtain = t.kind === 'curtain' || t.kind === 'sheer' || t.kind === 'day-night';
  const recess = t.mount === 'recess' && !isCurtain;
  const span = (recess ? o.width - 10 : o.width + 2 * t.overlap) * M;
  // Top of the treatment.
  const probe = add(add(ws.wall.a, mul(ws.dir, o.offset)), mul(ws.normal, s * (ws.wall.thickness / 2 + 150)));
  const ceilH = ceilingHeightAt(ctx.project, ctx.roomOutlines, probe) ?? ws.wall.height;
  const headTop = o.sill + o.height;
  let yTop = t.mount === 'ceiling' ? ceilH - 15 : recess ? headTop - 5 : Math.min(ceilH - 15, headTop + 150);
  if (ctx.cutHeight !== undefined) yTop = Math.min(yTop, ctx.cutHeight);
  let yBot = isCurtain
    ? t.drop === 'floor' ? 15 : Math.max(15, o.sill - 80)
    : recess ? o.sill + 5 : Math.max(15, o.sill - 60);
  if (o.kind === 'door') yBot = 15;
  if (yTop - yBot < 100) return g;
  const Ht = (yTop - yBot) * M;
  const yT = yTop * M;
  const yB = yBot * M;

  if (isCurtain) {
    const layers: { m: THREE.Material; z: number; open: number }[] = [];
    if (t.kind === 'curtain') layers.push({ m: mat, z: 0.12, open: t.open });
    if (t.kind === 'sheer') layers.push({ m: sheer, z: 0.08, open: t.open });
    if (t.kind === 'day-night') {
      layers.push({ m: sheer, z: 0.07, open: Math.min(t.open, 0.15) });
      layers.push({ m: mat, z: 0.15, open: t.open });
    }
    for (const L of layers) {
      const half = span / 2;
      const w = half * (1 - 0.78 * L.open);
      const geo = pleated(w, Ht - 0.02, L.open);
      add3(geo, L.m, -half + w / 2, yB + (Ht - 0.02) / 2, face + L.z, L.m.transparent !== true);
      add3(geo, L.m, half - w / 2, yB + (Ht - 0.02) / 2, face + L.z, L.m.transparent !== true);
      // Track or rod.
      if (t.mount === 'ceiling') add3(new THREE.BoxGeometry(span + 0.04, 0.02, 0.03), hw, 0, yT - 0.0, face + L.z, false);
      else {
        const rod = new THREE.CylinderGeometry(0.0125, 0.0125, span + 0.12, 16);
        rod.rotateZ(Math.PI / 2);
        add3(rod, ctx.matFor('treatment:rod', 'metal-black'), 0, yT, face + L.z, false);
      }
    }
    return g;
  }

  const zf = recess ? face - 0.05 : face + 0.04;
  const lowered = Math.max(0.06, Ht * (1 - t.open));
  switch (t.kind) {
    case 'roller':
    case 'zebra': {
      const tube = new THREE.CylinderGeometry(0.03, 0.03, span, 20);
      tube.rotateZ(Math.PI / 2);
      add3(tube, hw, 0, yT - 0.03, zf, false);
      const yTopFabric = yT - 0.06;
      const len = Math.max(0.02, lowered - 0.06);
      if (t.kind === 'roller') {
        add3(new THREE.PlaneGeometry(span - 0.01, len), mat, 0, yTopFabric - len / 2, zf);
      } else {
        // Alternating opaque and sheer bands, 75 mm each.
        const band = 0.075;
        const opaque: THREE.BufferGeometry[] = [];
        const clear: THREE.BufferGeometry[] = [];
        for (let k = 0, y = yTopFabric; y > yTopFabric - len + 0.001; k++, y -= band) {
          const h = Math.min(band, y - (yTopFabric - len));
          const p = new THREE.PlaneGeometry(span - 0.01, h);
          p.translate(0, y - h / 2, 0);
          (k % 2 === 0 ? opaque : clear).push(p);
        }
        if (opaque.length) add3(mergeGeometries(opaque), mat, 0, 0, zf);
        if (clear.length) add3(mergeGeometries(clear), sheer, 0, 0, zf, false);
      }
      add3(new THREE.BoxGeometry(span - 0.01, 0.02, 0.012), hw, 0, yTopFabric - len - 0.01, zf, false);
      break;
    }
    case 'venetian': {
      const isTimber = t.materialId.includes('timber');
      const sw = isTimber ? 0.05 : 0.025;
      const pitch = sw * 0.88;
      const total = Math.floor((Ht - 0.05) / pitch);
      const down = Math.floor(total * (1 - t.open));
      const slats: THREE.BufferGeometry[] = [];
      const tilt = (t.tilt * Math.PI) / 180;
      for (let k = 0; k < total; k++) {
        const slat = new THREE.BoxGeometry(span - 0.01, isTimber ? 0.003 : 0.0012, sw);
        if (k < down) {
          slat.rotateX(tilt);
          slat.translate(0, yT - 0.05 - pitch * (k + 0.5), zf + sw / 2 + 0.005);
        } else {
          // Raised: stacked under the headrail.
          const j = k - down;
          slat.translate(0, yT - 0.05 - (down * pitch) - 0.004 * (j + 1), zf + sw / 2 + 0.005);
        }
        slats.push(slat);
      }
      if (slats.length) add3(mergeGeometries(slats), mat, 0, 0, 0);
      add3(new THREE.BoxGeometry(span, 0.05, 0.055), hw, 0, yT - 0.025, zf + 0.03, false);
      break;
    }
    case 'vertical': {
      const pitch = 0.08;
      const cover = span * (1 - 0.85 * t.open);
      const count = Math.max(1, Math.ceil(cover / pitch));
      const vanes: THREE.BufferGeometry[] = [];
      const rot = ((90 - t.tilt) * Math.PI) / 180;
      for (let k = 0; k < count; k++) {
        const v = new THREE.BoxGeometry(0.089, Ht - 0.06, 0.0015);
        v.rotateY(rot);
        v.translate(-span / 2 + pitch / 2 + k * pitch, yB + (Ht - 0.06) / 2, zf + 0.06);
        vanes.push(v);
      }
      add3(mergeGeometries(vanes), mat, 0, 0, 0);
      add3(new THREE.BoxGeometry(span, 0.04, 0.05), hw, 0, yT - 0.02, zf + 0.06, false);
      break;
    }
    case 'roman': {
      const len = Math.max(0.15, lowered - 0.04);
      const yLow = yT - 0.04 - len;
      add3(new THREE.PlaneGeometry(span - 0.01, len), mat, 0, yLow + len / 2, zf);
      // Fold seams on the lowered part and a stack of folds at the bottom when raised.
      const rods: THREE.BufferGeometry[] = [];
      for (let y = yLow + 0.25; y < yT - 0.1; y += 0.25) {
        const r = new THREE.CylinderGeometry(0.006, 0.006, span - 0.01, 8);
        r.rotateZ(Math.PI / 2);
        r.translate(0, y, zf + 0.004);
        rods.push(r);
      }
      const stack = Math.round((t.open * Ht) / 0.2);
      for (let j = 0; j < stack; j++) {
        const r = new THREE.CylinderGeometry(0.035, 0.035, span - 0.01, 16, 1, false, 0, Math.PI);
        r.rotateZ(Math.PI / 2);
        r.translate(0, yLow + 0.035 + j * 0.05, zf + 0.002);
        rods.push(r);
      }
      if (rods.length) add3(mergeGeometries(rods), mat, 0, 0, 0);
      add3(new THREE.BoxGeometry(span, 0.04, 0.04), hw, 0, yT - 0.02, zf + 0.02, false);
      break;
    }
  }
  return g;
}

/** Everything above, in one call. */
export function buildCustomisations(ctx: CustomContext, group: THREE.Group) {
  buildCeilings(ctx, group);
  buildFeatures(ctx, group);
  buildSkirting(ctx, group);
  buildTreatments(ctx, group);
}
