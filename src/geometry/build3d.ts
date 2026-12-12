// Builds the three.js scene graph (in metres) from the plan solution.
import * as THREE from 'three/webgpu';
import type { Opening, Project, Vec2 } from '../model/types';
import { DEFAULT_SURFACES, GLASS_TYPES } from '../model/presets';
import { surfaceMaterialId } from '../model/store';
import { findFaces, openSpans, roomOnSide, roomOutline, solvePlan, type OpenSpan, type WallSolved, type RoomOutline } from './plan';
import { add, mul, pointInPolygon } from './vec';
import { buildElectrical } from './electrical3d';
import { buildCustomisations } from './custom3d';
import { buildBuiltins } from './builtins3d';
import { getMaterial } from '../render/materials';
import { MeshBuilder } from './meshBuilder';

const M = 0.001; // mm -> m

export interface BuildOptions {
  levelId: string;
  /** Hide ceilings (dollhouse view). */
  hideCeilings: boolean;
  /** Cut walls at this height (mm) for a plan-style cutaway; undefined = full height. */
  cutHeight?: number;
  /** proposed = after renovation; existing = before (no new walls / customisations); changes = proposed + ghosts. */
  phase?: 'proposed' | 'existing' | 'changes';
  onTextureReady?: () => void;
}

export interface SurfaceInfo {
  key: string; // surface key used by schemes
  kind: 'wall' | 'floor' | 'ceiling' | 'reveal' | 'threshold' | 'opening' | 'top' | 'object' | 'electrical' | 'feature' | 'skirting' | 'treatment' | 'builtin';
  id: string; // owning element id
  label: string;
}

const WET = /bath|toilet|wc|shower|powder/i;

/** Plan point at height h -> three.js Vector3 in metres. */
const P = (p: Vec2, h: number) => new THREE.Vector3(p.x * M, h * M, p.y * M);

export interface BuiltScene {
  group: THREE.Group;
  roomOutlines: Map<string, RoomOutline>;
  /** Walled spaces with no ceiling of their own (an unnamed space, a room not yet closed): see openSpans. */
  openSpans: OpenSpan[];
  solved: Map<string, WallSolved>;
}

export function buildScene(project: Project, opts: BuildOptions): BuiltScene {
  const group = new THREE.Group();
  group.name = 'building';
  const view = opts.phase === 'existing' ? 'existing' : 'proposed';
  const plan = solvePlan(project, opts.levelId, view);
  const faces = findFaces(project, opts.levelId, view);
  const roomOutlines = new Map<string, RoomOutline>();
  for (const r of Object.values(project.rooms)) {
    if (r.levelId !== opts.levelId) continue;
    const o = roomOutline(faces, r.seed);
    if (o) roomOutlines.set(r.id, o);
  }
  const roomPolys = [...roomOutlines.entries()].map(([id, o]) => ({ id, poly: o.centre }));

  // A surface whose material was deleted (scheme value '' or an id no longer in the library)
  // renders bare: getMaterial(undefined) is the neutral 'no finish' grey.
  const matFor = (key: string, fallbackId: string) => {
    const id = surfaceMaterialId(project, key) ?? fallbackId;
    return getMaterial(project.materials[id], opts.onTextureReady);
  };
  const addMesh = (b: MeshBuilder, key: string, fallbackId: string, info: Omit<SurfaceInfo, 'key'>) => {
    if (b.empty()) return;
    const mesh = new THREE.Mesh(b.geometry(), matFor(key, fallbackId));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.surface = { key, ...info } satisfies SurfaceInfo;
    mesh.name = key;
    group.add(mesh);
    return mesh;
  };

  // ---- Walls -------------------------------------------------------------------------------
  for (const ws of plan.walls.values()) {
    const w = ws.wall;
    const height = opts.cutHeight !== undefined ? Math.min(w.height, opts.cutHeight) : w.height;
    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? 1 : -1;
      const range = side === 'L' ? ws.leftRange : ws.rightRange;
      const u0 = Math.min(range[0], range[1]);
      const u1 = Math.max(range[0], range[1]);
      if (u1 - u0 < 0.5) continue;
      const roomId = roomOnSide(ws, side, roomPolys);
      const room = roomId ? project.rooms[roomId] : undefined;
      const wet = room ? WET.test(room.name) : false;
      const off = mul(ws.normal, (s * w.thickness) / 2);
      const holes: [number, number][][] = [];
      for (const o of ws.openings) {
        const a = Math.max(u0 + 1, o.offset - o.width / 2);
        const b = Math.min(u1 - 1, o.offset + o.width / 2);
        const lo = Math.max(1, o.sill);
        const hi = Math.min(height - 1, o.sill + o.height);
        if (b - a < 2 || hi - lo < 2) continue;
        // Doors reach the floor: make the hole touch v=0 by using a notch in the outline instead.
        holes.push([[a, o.sill <= 0 ? 0 : lo], [b, o.sill <= 0 ? 0 : lo], [b, hi], [a, hi]]);
      }
      // Door holes that touch the floor are cut out of the outline (earcut needs holes inside).
      const floorCuts = holes.filter((h) => h[0][1] === 0).sort((p, q) => p[0][0] - q[0][0]);
      const innerHoles = holes.filter((h) => h[0][1] !== 0);
      const outer: [number, number][] = [[u0, 0]];
      for (const c of floorCuts) {
        outer.push([c[0][0], 0], [c[0][0], c[2][1]], [c[1][0], c[2][1]], [c[1][0], 0]);
      }
      outer.push([u1, 0], [u1, height], [u0, height]);
      const b = new MeshBuilder();
      const normal3 = new THREE.Vector3(ws.normal.x * s, 0, ws.normal.y * s);
      b.polygon(
        outer, innerHoles,
        (u, v) => P(add(add(w.a, mul(ws.dir, u)), off), v),
        normal3,
        (u, v) => [(side === 'L' ? u : -u) * M, v * M],
      );
      addMesh(b, `wall:${w.id}:${side}`, wet ? DEFAULT_SURFACES.wetWall : DEFAULT_SURFACES.wall, {
        kind: 'wall', id: w.id, label: `${room?.name ?? 'Outside'} wall`,
      });
    }

    // Reveals (jambs, heads, sills) of openings, using the wall's paint.
    const rev = new MeshBuilder();
    const L = mul(ws.normal, w.thickness / 2);
    const R = mul(ws.normal, -w.thickness / 2);
    for (const o of ws.openings) {
      const a = o.offset - o.width / 2;
      const b2 = o.offset + o.width / 2;
      const lo = o.sill;
      const hi = Math.min(height, o.sill + o.height);
      const at = (u: number, side: Vec2) => add(add(w.a, mul(ws.dir, u)), side);
      const t = w.thickness * M;
      // Jambs.
      const dirN = new THREE.Vector3(ws.dir.x, 0, ws.dir.y);
      rev.quad([P(at(a, L), lo), P(at(a, R), lo), P(at(a, R), hi), P(at(a, L), hi)], dirN, [[0, lo * M], [t, lo * M], [t, hi * M], [0, hi * M]]);
      rev.quad([P(at(b2, L), lo), P(at(b2, R), lo), P(at(b2, R), hi), P(at(b2, L), hi)], dirN.clone().negate(), [[0, lo * M], [t, lo * M], [t, hi * M], [0, hi * M]]);
      // Head.
      if (hi < height - 1) {
        rev.quad([P(at(a, L), hi), P(at(b2, L), hi), P(at(b2, R), hi), P(at(a, R), hi)], new THREE.Vector3(0, -1, 0), [[a * M, 0], [b2 * M, 0], [b2 * M, t], [a * M, t]]);
      }
      // Sill (windows).
      if (lo > 0) {
        rev.quad([P(at(a, L), lo), P(at(b2, L), lo), P(at(b2, R), lo), P(at(a, R), lo)], new THREE.Vector3(0, 1, 0), [[a * M, 0], [b2 * M, 0], [b2 * M, t], [a * M, t]]);
      }
    }
    addMesh(rev, `wall:${w.id}:L`, DEFAULT_SURFACES.wall, { kind: 'reveal', id: w.id, label: 'Opening reveal' });

    // Wall top (visible in cutaway / dollhouse views).
    const top = new MeshBuilder();
    const fp = ws.footprint.map((p) => [p.x, p.y] as [number, number]);
    top.polygon(fp, [], (x, y) => P({ x, y }, height), new THREE.Vector3(0, 1, 0), (x, y) => [x * M, y * M]);
    const topMesh = addMesh(top, `walltop:${w.id}`, 'concrete-screed', { kind: 'top', id: w.id, label: 'Wall top' });
    if (topMesh) {
      (topMesh as THREE.Mesh).material = cutMaterial(w.type === 'rc') as THREE.Material;
      topMesh.castShadow = false;
    }

    // Free wall ends get end caps.
    for (const end of [ws.startA, ws.endB]) {
      if (end.degree !== 1) continue;
      const cap = new MeshBuilder();
      const outward = end === ws.startA ? mul(ws.dir, -1) : ws.dir;
      cap.quad([P(end.left, 0), P(end.right, 0), P(end.right, height), P(end.left, height)], new THREE.Vector3(outward.x, 0, outward.y), [[0, 0], [w.thickness * M, 0], [w.thickness * M, height * M], [0, height * M]]);
      addMesh(cap, `wall:${w.id}:L`, DEFAULT_SURFACES.wall, { kind: 'reveal', id: w.id, label: 'Wall end' });
    }

    // Thresholds under doors and open passages.
    for (const o of ws.openings) {
      if (o.sill > 0) continue;
      const th = new MeshBuilder();
      const a = o.offset - o.width / 2;
      const b2 = o.offset + o.width / 2;
      const at = (u: number, side: Vec2) => add(add(w.a, mul(ws.dir, u)), side);
      const corners = [at(a, L), at(b2, L), at(b2, R), at(a, R)];
      th.quad(corners.map((c) => P(c, 0)), new THREE.Vector3(0, 1, 0), corners.map((c) => [c.x * M, c.y * M] as [number, number]));
      const roomId = roomOnSide(ws, 'L', roomPolys) ?? roomOnSide(ws, 'R', roomPolys);
      addMesh(th, roomId ? `room:${roomId}:floor` : `threshold:${o.id}`, DEFAULT_SURFACES.floor, { kind: 'threshold', id: o.id, label: 'Threshold' });
    }

    for (const o of ws.openings) group.add(buildOpening(project, ws, o));
  }

  // ---- Floors and ceilings --------------------------------------------------------------------
  for (const [roomId, outline] of roomOutlines) {
    const room = project.rooms[roomId];
    const wet = WET.test(room.name);
    const pts = outline.inner.map((p) => [p.x, p.y] as [number, number]);
    const floor = new MeshBuilder();
    floor.polygon(pts, [], (x, y) => P({ x, y }, room.floorOffset), new THREE.Vector3(0, 1, 0), (x, y) => [x * M, -y * M]);
    addMesh(floor, `room:${roomId}:floor`, wet ? DEFAULT_SURFACES.wetFloor : DEFAULT_SURFACES.floor, { kind: 'floor', id: roomId, label: `${room.name} floor` });
    if (!opts.hideCeilings && opts.cutHeight === undefined) {
      const ceil = new MeshBuilder();
      // The slab runs on into the walls (to their centre lines). Stopping at the wall face leaves a
      // hairline between slab and wall that the sun's shadow map cannot resolve: a bright line
      // along the top of the far wall.
      const slab = outline.centre.length >= 3 ? outline.centre.map((p) => [p.x, p.y] as [number, number]) : pts;
      ceil.polygon(slab, [], (x, y) => P({ x, y }, room.ceilingHeight), new THREE.Vector3(0, -1, 0), (x, y) => [x * M, y * M]);
      addMesh(ceil, `room:${roomId}:ceiling`, DEFAULT_SURFACES.ceiling, { kind: 'ceiling', id: roomId, label: `${room.name} ceiling` });
    }
  }
  // ---- Renovation customisations ---------------------------------------------------------
  if (view === 'proposed') buildCustomisations({
    project, levelId: opts.levelId, roomOutlines, solved: plan.walls,
    matFor: (key, fallback) => matFor(key, fallback) as THREE.Material,
    hideCeilings: opts.hideCeilings, cutHeight: opts.cutHeight,
  }, group);

  // ---- Electrical points ------------------------------------------------------------------
  const floorOf = (p: Vec2) => {
    const r = roomPolys.find((rp) => pointInPolygon(p, rp.poly));
    return r ? project.rooms[r.id].floorOffset : 0;
  };
  if (view === 'proposed') {
    group.add(buildElectrical(project, opts.levelId, plan.walls, floorOf));
    group.add(buildBuiltins(project, opts, floorOf));
  }
  if (opts.phase === 'changes') group.add(buildPhaseGhosts(project, opts.levelId));
  return { group, roomOutlines, solved: plan.walls, openSpans: openSpans(project, opts.levelId, view, faces, roomOutlines.values()) };
}

let cutMats: Record<string, THREE.MeshBasicMaterial> = {};
function cutMaterial(structural: boolean) {
  const k = structural ? 'rc' : 'other';
  if (!cutMats[k]) cutMats[k] = new THREE.MeshBasicMaterial({ color: structural ? 0x4a4f57 : 0x8a8f96 });
  return cutMats[k];
}

// ---- Doors and windows ----------------------------------------------------------------------

function box(w: number, h: number, d: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function buildOpening(project: Project, ws: WallSolved, o: Opening): THREE.Group {
  const g = new THREE.Group();
  g.name = `opening:${o.id}`;
  const w = ws.wall;
  const centre = add(w.a, mul(ws.dir, o.offset));
  g.position.copy(P(centre, o.sill));
  // Local frame: x along the wall, z along the wall normal (towards L side), y up.
  g.rotation.y = -Math.atan2(ws.dir.y, ws.dir.x);
  const leafMat = getMaterial(project.materials[o.leafMaterialId ?? DEFAULT_SURFACES.doorLeaf]);
  // A door's frame is joinery and takes the leaf's finish unless one was chosen; a window's is metal.
  const frameMat = o.kind === 'door' && !o.frameMaterialId
    ? leafMat
    : getMaterial(project.materials[o.frameMaterialId ?? DEFAULT_SURFACES.frame]);
  const W = o.width * M;
  const H = o.height * M;
  const T = w.thickness * M;
  const info: SurfaceInfo = { key: `opening:${o.id}:frame`, kind: 'opening', id: o.id, label: o.kind };
  const tag = (m: THREE.Object3D) => {
    m.traverse((c) => (c.userData.surface = info));
    return m;
  };
  if (o.kind === 'window') {
    buildWindow(g, o, W, H, frameMat, getMaterial(project.materials['metal-chrome']), tag, info);
  } else if (o.kind === 'door') {
    const f = 0.04;
    const depth = Math.min(T, 0.12) + 0.01;
    // Frame lining the opening.
    g.add(tag(at(box(f, H, depth, frameMat), -W / 2 + f / 2, H / 2, 0)));
    g.add(tag(at(box(f, H, depth, frameMat), W / 2 - f / 2, H / 2, 0)));
    g.add(tag(at(box(W, f, depth, frameMat), 0, H - f / 2, 0)));
    // Architrave: the flat trim on each face of the wall that covers the joint between frame and
    // plaster. Without it a doorway reads as a hole cut in a box.
    const aw = 0.06;
    const ad = 0.012;
    for (const side of [1, -1]) {
      const z = side * (T / 2 + ad / 2);
      g.add(tag(at(box(aw, H + aw, ad, frameMat), -W / 2 - aw / 2 + 0.005, (H + aw) / 2, z)));
      g.add(tag(at(box(aw, H + aw, ad, frameMat), W / 2 + aw / 2 - 0.005, (H + aw) / 2, z)));
      g.add(tag(at(box(W - 0.01, aw, ad, frameMat), 0, H + aw / 2, z)));
    }
    const leafW = W - 2 * f;
    const leafH = H - f - 0.01;
    const lt = 0.04;
    const sliding = o.style === 'sliding' || o.style === 'pocket';
    if (sliding) {
      const leaf = box(leafW / 2 + 0.05, leafH, lt, leafMat);
      leaf.position.set(-leafW / 4, leafH / 2, T / 2 + lt);
      g.add(tag(leaf));
    } else {
      // Hinged leaf, shown ajar so the room beyond stays visible.
      const hinge = new THREE.Group();
      const sx = o.flipX ? 1 : -1;
      const sz = o.flipY ? -1 : 1;
      hinge.position.set((sx * leafW) / 2, 0, (sz * T) / 2);
      const leaf = box(leafW, leafH, lt, leafMat);
      leaf.position.set((-sx * leafW) / 2, leafH / 2, (sz * lt) / 2);
      hinge.add(tag(leaf));
      const handle = box(0.12, 0.02, 0.05, getMaterial(project.materials['metal-chrome']));
      handle.position.set(-sx * (leafW - 0.07), 1.0, sz * (lt + 0.02));
      hinge.add(handle);
      hinge.rotation.y = sx * sz * (70 * Math.PI) / 180;
      g.add(hinge);
    }
  }
  return g;
}

const glassCache = new Map<string, THREE.MeshPhysicalMaterial>();
/** Real-time glass look for a glazing type; the path tracer swaps in transmissive glass. */
function glassMaterial(o: Opening) {
  const type = GLASS_TYPES[o.glass] ?? GLASS_TYPES.clear;
  const key = `${o.glass}:${o.glassTransmittance.toFixed(2)}`;
  let m = glassCache.get(key);
  if (!m) {
    const frosted = type.haze > 0;
    m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(type.tint), roughness: frosted ? 0.6 : 0.02, transparent: true, depthWrite: false,
      opacity: frosted ? 0.82 : 0.08 + (1 - o.glassTransmittance) * 0.55, metalness: o.glass === 'reflective' ? 0.6 : 0,
    });
    m.userData.isGlass = true;
    m.userData.transmittance = o.glassTransmittance;
    m.userData.tint = type.tint;
    m.userData.haze = type.haze;
    glassCache.set(key, m);
  }
  return m;
}

/**
 * Window: outer frame, then sashes or fixed lights. Sliding windows have overlapping sashes on
 * two tracks; casement / top-hung have a sash frame and handle on the opening light; mullions
 * and transoms follow panesX/panesY (0 = automatic from style and size).
 */
function buildWindow(
  g: THREE.Group, o: Opening, W: number, H: number, frameMat: THREE.Material, handleMat: THREE.Material,
  tag: (m: THREE.Object3D) => THREE.Object3D, info: SurfaceInfo,
) {
  const f = (o.frameWidth ?? 50) * M;
  const depth = 0.07;
  g.add(tag(at(box(W, f, depth, frameMat), 0, f / 2, 0)));
  g.add(tag(at(box(W, f, depth, frameMat), 0, H - f / 2, 0)));
  g.add(tag(at(box(f, H, depth, frameMat), -W / 2 + f / 2, H / 2, 0)));
  g.add(tag(at(box(f, H, depth, frameMat), W / 2 - f / 2, H / 2, 0)));
  const glass = glassMaterial(o);
  const pane = (w: number, h: number, x: number, y: number, z: number) => {
    for (const r of [0, Math.PI]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
      p.position.set(x, y, z);
      p.rotation.y = r;
      p.userData.surface = info;
      p.castShadow = false;
      g.add(p);
    }
  };
  const sashFrame = (x0: number, x1: number, y0: number, y1: number, z: number, sf: number, d: number) => {
    const w = x1 - x0;
    const h = y1 - y0;
    g.add(tag(at(box(w, sf, d, frameMat), (x0 + x1) / 2, y0 + sf / 2, z)));
    g.add(tag(at(box(w, sf, d, frameMat), (x0 + x1) / 2, y1 - sf / 2, z)));
    g.add(tag(at(box(sf, h, d, frameMat), x0 + sf / 2, (y0 + y1) / 2, z)));
    g.add(tag(at(box(sf, h, d, frameMat), x1 - sf / 2, (y0 + y1) / 2, z)));
  };
  const ix0 = -W / 2 + f;
  const ix1 = W / 2 - f;
  const iy0 = f;
  const iy1 = H - f;
  const iw = ix1 - ix0;
  const ih = iy1 - iy0;
  const auto = o.style === 'sliding' ? 2 : o.width > 1800 ? 3 : o.width > 900 ? 2 : 1;
  const cols = o.panesX > 0 ? o.panesX : auto;
  const rows = o.panesY > 0 ? o.panesY : 1;
  const sf = f * 0.6;
  if (o.style === 'sliding') {
    // Overlapping sashes on alternating tracks.
    const sw = iw / cols + sf;
    for (let i = 0; i < cols; i++) {
      const x0 = Math.max(ix0, ix0 + (iw / cols) * i - sf / 2);
      const x1 = Math.min(ix1, x0 + sw);
      const z = (i % 2 === 0 ? 1 : -1) * 0.016;
      sashFrame(x0, x1, iy0, iy1, z, sf, 0.028);
      for (let r = 0; r < rows; r++) {
        const y0 = iy0 + sf + ((ih - 2 * sf) / rows) * r;
        const y1 = y0 + (ih - 2 * sf) / rows;
        if (r > 0) g.add(tag(at(box(x1 - x0, sf * 0.7, 0.028, frameMat), (x0 + x1) / 2, y0, z)));
        pane(x1 - x0 - 2 * sf, y1 - y0 - (rows > 1 ? sf * 0.35 : 0), (x0 + x1) / 2, (y0 + y1) / 2, z);
      }
      const hx = i % 2 === 0 ? x1 - sf * 0.5 : x0 + sf * 0.5;
      g.add(at(box(0.012, 0.12, 0.02, handleMat), hx, iy0 + ih * 0.45, z + (i % 2 === 0 ? 0.02 : -0.02)));
    }
    return;
  }
  // Fixed lights / casements in a mullion & transom grid.
  const mw = f * 0.8;
  for (let i = 1; i < cols; i++) g.add(tag(at(box(mw, ih, depth, frameMat), ix0 + (iw * i) / cols, H / 2, 0)));
  for (let r = 1; r < rows; r++) g.add(tag(at(box(iw, mw, depth, frameMat), 0, iy0 + (ih * r) / rows, 0)));
  const operable = o.style === 'casement' || o.style === 'tophung';
  for (let i = 0; i < cols; i++) {
    for (let r = 0; r < rows; r++) {
      const x0 = ix0 + (iw * i) / cols + (i > 0 ? mw / 2 : 0);
      const x1 = ix0 + (iw * (i + 1)) / cols - (i < cols - 1 ? mw / 2 : 0);
      const y0 = iy0 + (ih * r) / rows + (r > 0 ? mw / 2 : 0);
      const y1 = iy0 + (ih * (r + 1)) / rows - (r < rows - 1 ? mw / 2 : 0);
      // One opening sash per window (first column, bottom row) for casement / top-hung styles.
      if (operable && i === 0 && r === 0) {
        sashFrame(x0, x1, y0, y1, 0.012, sf, 0.045);
        pane(x1 - x0 - 2 * sf, y1 - y0 - 2 * sf, (x0 + x1) / 2, (y0 + y1) / 2, 0.012);
        const handle = o.style === 'tophung' ? at(box(0.1, 0.014, 0.02, handleMat), (x0 + x1) / 2, y0 + sf / 2, 0.05) : at(box(0.014, 0.1, 0.02, handleMat), x1 - sf / 2, (y0 + y1) / 2, 0.05);
        g.add(handle);
      } else {
        pane(x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2, 0);
      }
    }
  }
}

function at(m: THREE.Object3D, x: number, y: number, z: number) {
  m.position.set(x, y, z);
  return m;
}

const ghostDemolish = new THREE.MeshBasicMaterial({ color: 0xe5484d, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
const ghostNew = new THREE.MeshBasicMaterial({ color: 0x2fbf71, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false });

/** Overlays are display colours: undo the camera exposure so they read the same at any EV. */
export function setOverlayExposure(exposure: number) {
  const k = 1 / Math.max(1e-6, exposure);
  ghostDemolish.color.setHex(0xe5484d).multiplyScalar(k * 0.6);
  ghostNew.color.setHex(0x2fbf71).multiplyScalar(k * 0.6);
}

/** Changes view: walls to be hacked as red ghosts, new walls wrapped in a green tint. */
function buildPhaseGhosts(project: Project, levelId: string): THREE.Group {
  const g = new THREE.Group();
  g.name = 'phase-ghosts';
  for (const w of Object.values(project.walls)) {
    if (w.levelId !== levelId || w.phase === 'existing') continue;
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (len < 1) continue;
    const grow = w.phase === 'new' ? 6 : 0;
    const m = new THREE.Mesh(new THREE.BoxGeometry((len + grow) * M, (w.height + grow) * M, (w.thickness + grow) * M), w.phase === 'new' ? ghostNew : ghostDemolish);
    m.position.set(((w.a.x + w.b.x) / 2) * M, ((w.height + grow) / 2) * M, ((w.a.y + w.b.y) / 2) * M);
    m.rotation.y = -Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
    m.userData.surface = { key: `wall:${w.id}:L`, kind: 'wall', id: w.id, label: w.phase === 'new' ? 'New wall' : 'Wall to be hacked' } satisfies SurfaceInfo;
    m.userData.isGhost = true;
    m.renderOrder = 2;
    g.add(m);
  }
  return g;
}
