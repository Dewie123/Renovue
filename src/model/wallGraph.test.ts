import { beforeEach, describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { sampleHomes } from './samples';
import { REPAIR_LABEL, useProject } from './store';
import { addOpening, addRectRoom, addWall, deleteWall, moveWall, settleWalls, wallRails } from './commands';
import { tidyAllWalls } from './wallGraph';
import { findFaces, roomOutline } from '../geometry/plan';
import { add, closestOnSegment, dist, mul, norm, pointInPolygon, sub } from '../geometry/vec';
import type { Project, Vec2, Wall } from './types';

const L1 = 'level-1';
const SPEC = { type: 'lightweight' as const, thickness: 100 };
const st = () => useProject.getState();
const walls = () => Object.values(st().project.walls);

/** A project with nothing drawn on it. */
function blank(): Project {
  const p = structuredClone(sampleProject());
  for (const k of ['walls', 'openings', 'rooms', 'lights', 'electrical', 'features', 'treatments', 'builtins', 'ceilings', 'surfaces', 'objects'] as const) {
    (p as Record<string, unknown>)[k] = {};
  }
  return { ...p, presets: [], activePresetId: undefined };
}

/** No two walls between the same two corners, and no wall end resting on the middle of another. */
function expectCleanGraph() {
  const ws = walls();
  for (const a of ws) {
    for (const b of ws) {
      if (a === b) continue;
      const twin = (dist(a.a, b.a) <= 2 && dist(a.b, b.b) <= 2) || (dist(a.a, b.b) <= 2 && dist(a.b, b.a) <= 2);
      expect(twin, `${a.id} lies on ${b.id}`).toBe(false);
      for (const p of [b.a, b.b]) {
        const c = closestOnSegment(p, a.a, a.b);
        const resting = c.distance <= 2 && dist(p, a.a) > 2 && dist(p, a.b) > 2;
        expect(resting, `${b.id} ends on the middle of ${a.id}`).toBe(false);
      }
    }
  }
}

const wallBetween = (p: Vec2, q: Vec2) =>
  walls().find((w) => (dist(w.a, p) <= 2 && dist(w.b, q) <= 2) || (dist(w.a, q) <= 2 && dist(w.b, p) <= 2));
const wallThrough = (p: Vec2) => walls().filter((w) => closestOnSegment(p, w.a, w.b).distance <= 2);
/** Where an opening is in the plan. */
const openingAt = (id: string): Vec2 => {
  const o = st().project.openings[id];
  const w = st().project.walls[o.wallId];
  return add(w.a, mul(norm(sub(w.b, w.a)), o.offset));
};
const roomNamed = (name: string) => Object.values(st().project.rooms).find((r) => r.name === name)!;
const outlineOf = (name: string) => roomOutline(findFaces(st().project, L1), roomNamed(name).seed);

describe('a room drawn inside a room', () => {
  beforeEach(() => {
    st().load(blank());
    addRectRoom({ x: 0, y: 0 }, { x: 6000, y: 4000 }, SPEC, L1, 'Living');
  });

  it('a storeroom in the corner leaves the living room whole, with no wall on top of another', () => {
    addRectRoom({ x: 0, y: 0 }, { x: 1500, y: 1200 }, SPEC, L1, 'Store');
    expectCleanGraph();
    const living = outlineOf('Living')!;
    const store = outlineOf('Store')!;
    expect(living).toBeDefined();
    expect(store).toBeDefined();
    expect(living).not.toBe(store);
    // Centre lines: the living room is the 6 x 4 m rectangle less the 1.5 x 1.2 m corner.
    const area = (o: { centre: Vec2[] }) => Math.abs(o.centre.reduce((s, p, i) => {
      const q = o.centre[(i + 1) % o.centre.length];
      return s + p.x * q.y - q.x * p.y;
    }, 0)) / 2e6;
    expect(area(store)).toBeCloseTo(1.8, 6);
    expect(area(living)).toBeCloseTo(24 - 1.8, 6);
    // 4 outer walls, two of them now in two pieces, and the storeroom's two own walls.
    expect(walls()).toHaveLength(8);
  });

  it('moves the living room name out of a room drawn over it', () => {
    // The living room's name sits at its centre (3000, 2000); this room covers that point.
    addRectRoom({ x: 2000, y: 0 }, { x: 4000, y: 4000 }, SPEC, L1, 'Study');
    const faces = findFaces(st().project, L1);
    const living = roomOutline(faces, roomNamed('Living').seed)!;
    const study = roomOutline(faces, roomNamed('Study').seed)!;
    expect(living).toBeDefined();
    expect(study).toBeDefined();
    expect(living).not.toBe(study);
    expect(pointInPolygon(roomNamed('Living').seed, study.centre)).toBe(false);
  });

  it('a room drawn exactly over a named room adds no walls and no second name', () => {
    addRectRoom({ x: 0, y: 0 }, { x: 6000, y: 4000 }, SPEC, L1, 'Again');
    expect(walls()).toHaveLength(4);
    expect(Object.values(st().project.rooms).map((r) => r.name)).toEqual(['Living']);
  });

  it('keeps the window of a wall the new room is drawn against', () => {
    const top = wallBetween({ x: 0, y: 0 }, { x: 6000, y: 0 })!;
    const win = addOpening(top.id, 'window', 900, 1000, 1200, 900, 'casement');
    const door = addOpening(top.id, 'door', 4000, 900, 2100, 0, 'swing');
    const [winAt, doorAt] = [openingAt(win), openingAt(door)];
    addRectRoom({ x: 0, y: 0 }, { x: 1500, y: 1200 }, SPEC, L1, 'Store');
    expectCleanGraph();
    // Both are still there, where they were, each on the one wall that now runs past it.
    for (const [id, at] of [[win, winAt], [door, doorAt]] as const) {
      expect(dist(openingAt(id), at)).toBeLessThan(0.001);
      expect(wallThrough(at).map((w) => w.id)).toEqual([st().project.openings[id].wallId]);
    }
    st().undo();
    expect(walls()).toHaveLength(4);
    expect(dist(openingAt(door), doorAt)).toBeLessThan(0.001);
  });

  it('the thicker wall already there is kept where a new wall is drawn along it', () => {
    const top = wallBetween({ x: 0, y: 0 }, { x: 6000, y: 0 })!;
    st().update('thick', (d) => void (d.walls[top.id].thickness = 200));
    addWall({ x: 1000, y: 0 }, { x: 3000, y: 0 }, { type: 'drywall', thickness: 75 }, L1);
    expectCleanGraph();
    expect(walls()).toHaveLength(4);
    expect(st().project.walls[top.id].thickness).toBe(200);
    expect(dist(st().project.walls[top.id].a, st().project.walls[top.id].b)).toBe(6000);
  });

  it('a wall drawn across the room and out the other side is split where it crosses', () => {
    addWall({ x: 3000, y: -1000 }, { x: 3000, y: 5000 }, SPEC, L1);
    expectCleanGraph();
    // Two halves of the room, each a closed face.
    const faces = findFaces(st().project, L1);
    expect(faces).toHaveLength(2);
    expect(walls()).toHaveLength(4 + 2 + 3);
  });

  it('a new wall may stand where a wall is to be hacked', () => {
    const top = wallBetween({ x: 0, y: 0 }, { x: 6000, y: 0 })!;
    st().update('hack', (d) => void (d.walls[top.id].phase = 'demolish'));
    const id = addWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, { type: 'drywall', thickness: 75 }, L1)!;
    // Both are kept, the drawn one as the new wall, and they stay through later tidying.
    settleWalls(L1, [], 'x', 'x');
    expect(st().project.walls[top.id].phase).toBe('demolish');
    expect(st().project.walls[id].phase).toBe('new');
    expect(walls()).toHaveLength(5);
  });
});

describe('moving the stem of a T', () => {
  let stem: Wall;
  let door: string;
  let doorAt: Vec2;
  beforeEach(() => {
    st().load(blank());
    addRectRoom({ x: 0, y: 0 }, { x: 6000, y: 4000 }, SPEC, L1, 'Living');
    const top = wallBetween({ x: 0, y: 0 }, { x: 6000, y: 0 })!;
    door = addOpening(top.id, 'door', 4000, 900, 2100, 0, 'swing');
    doorAt = openingAt(door);
    // A partition from the top wall to the bottom wall.
    const id = addWall({ x: 2000, y: 0 }, { x: 2000, y: 4000 }, SPEC, L1)!;
    stem = st().project.walls[id];
    expect(walls()).toHaveLength(7);
  });

  it('slides the stem along the walls it stands on, which stay where they are', () => {
    const rails = wallRails(stem.id);
    expect(rails?.a && rails?.b).toBeTruthy();
    for (let i = 0; i < 30; i++) moveWall(stem.id, { x: 10, y: 0 }, 'wall-drag', rails);
    settleWalls(L1, [stem.id], 'Move wall', 'wall-drag');
    const w = st().project.walls[stem.id];
    expect(w.a).toEqual({ x: 2300, y: 0 });
    expect(w.b).toEqual({ x: 2300, y: 4000 });
    expectCleanGraph();
    // Same walls as before: the outer walls are still straight, just split in a different place.
    expect(walls()).toHaveLength(7);
    for (const o of walls()) expect(o.a.x === o.b.x || o.a.y === o.b.y, `${o.id} is square`).toBe(true);
    expect(wallBetween({ x: 0, y: 0 }, { x: 2300, y: 0 })).toBeDefined();
    expect(wallBetween({ x: 2300, y: 0 }, { x: 6000, y: 0 })).toBeDefined();
    expect(dist(openingAt(door), doorAt)).toBeLessThan(0.001);
    // The whole drag is one undo step.
    st().undo();
    expect(st().project.walls[stem.id].a).toEqual({ x: 2000, y: 0 });
    expect(walls()).toHaveLength(7);
  });

  it('carries the door across when the stem passes it', () => {
    const rails = wallRails(stem.id);
    for (let i = 0; i < 300; i++) moveWall(stem.id, { x: 10, y: 0 }, 'wall-drag', rails);
    expect(st().project.walls[stem.id].a.x).toBe(5000);
    expect(dist(openingAt(door), doorAt)).toBeLessThan(0.001);
    expect(wallThrough(doorAt).map((w) => w.id)).toEqual([st().project.openings[door].wallId]);
  });

  it('runs off the end of the wall as a free end, leaving the corner alone', () => {
    const rails = wallRails(stem.id);
    for (let i = 0; i < 450; i++) moveWall(stem.id, { x: 10, y: 0 }, 'wall-drag', rails);
    settleWalls(L1, [stem.id], 'Move wall', 'wall-drag');
    expect(st().project.walls[stem.id].a).toEqual({ x: 6500, y: 0 });
    // The room is its four walls again, in one piece each.
    expect(walls()).toHaveLength(5);
    expect(wallBetween({ x: 0, y: 0 }, { x: 6000, y: 0 })).toBeDefined();
    expect(wallBetween({ x: 6000, y: 0 }, { x: 6000, y: 4000 })).toBeDefined();
    expect(outlineOf('Living')).toBeDefined();
  });

  it('still stretches the neighbours of a wall at an ordinary corner', () => {
    const right = wallBetween({ x: 6000, y: 0 }, { x: 6000, y: 4000 })!;
    moveWall(right.id, { x: 500, y: 0 }, 'wall-drag', wallRails(right.id));
    expect(wallBetween({ x: 2000, y: 0 }, { x: 6500, y: 0 })).toBeDefined();
    expect(wallBetween({ x: 6500, y: 0 }, { x: 6500, y: 4000 })).toBeDefined();
    expectCleanGraph();
  });

  it('deleting the stem makes the walls it stood on one piece again', () => {
    deleteWall(stem.id);
    expect(walls()).toHaveLength(4);
    expect(dist(openingAt(door), doorAt)).toBeLessThan(0.001);
  });
});

describe('repairing a plan from before walls were kept clean', () => {
  /** The old bug: a storeroom drawn in the corner laid whole walls over parts of the outer walls. */
  function damaged(): Project {
    const p = blank();
    const wall = (id: string, a: [number, number], b: [number, number]): Wall => ({
      id, levelId: L1, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, thickness: 100, height: 2600, type: 'lightweight', phase: 'existing', noHack: false,
    });
    const list = [
      // Outer walls, split by the old code at the storeroom's corners.
      wall('top-1', [0, 0], [1500, 0]), wall('top-2', [1500, 0], [6000, 0]), wall('right', [6000, 0], [6000, 4000]),
      wall('bottom', [6000, 4000], [0, 4000]), wall('left-2', [0, 4000], [0, 1200]), wall('left-1', [0, 1200], [0, 0]),
      // The storeroom: two real walls and two lying on top-1 and left-1.
      wall('s-top', [0, 0], [1500, 0]), wall('s-right', [1500, 0], [1500, 1200]), wall('s-bottom', [1500, 1200], [0, 1200]), wall('s-left', [0, 1200], [0, 0]),
    ];
    p.walls = Object.fromEntries(list.map((w) => [w.id, w]));
    p.openings = {
      win: {
        id: 'win', wallId: 'top-1', kind: 'window', style: 'casement', offset: 700, width: 800, height: 1200, sill: 900, flipX: false, flipY: false,
        glassTransmittance: 0.7, glass: 'clear', panesX: 0, panesY: 0, frameWidth: 50,
      },
    };
    const room = (id: string, name: string, x: number, y: number) => ({
      id, levelId: L1, name, seed: { x, y }, ceilingHeight: 2600, floorOffset: 0, skirting: { height: 80, depth: 12, materialId: 'skirting-white', profile: 'flat' as const },
    });
    p.rooms = { living: room('living', 'Living', 3000, 2500), store: room('store', 'Store', 750, 600) };
    p.surfaces = { 'wall:s-top:R': 'paint-sage' };
    return p;
  }

  it('is done when the file is opened, as one step that can be undone', () => {
    st().load(damaged());
    expect(st().past.map((h) => h.label)).toEqual([REPAIR_LABEL]);
    expect(st().dirty).toBe(true);
    expectCleanGraph();
    expect(walls()).toHaveLength(8);
    expect(outlineOf('Living')).toBeDefined();
    expect(outlineOf('Store')).toBeDefined();
    // The wall with the window in it is the one kept, and it takes the other's finish.
    const p = st().project;
    expect(p.walls['top-1']).toBeDefined();
    expect(p.walls['s-top']).toBeUndefined();
    expect(p.openings.win.wallId).toBe('top-1');
    expect(p.surfaces['wall:top-1:R']).toBe('paint-sage');
    expect(p.surfaces['wall:s-top:R']).toBeUndefined();
    // Not a layout change to offer to the other options: this option starts from the mended plan.
    const active = p.presets.find((x) => x.id === p.activePresetId)!;
    expect(Object.keys(active.design.walls as object).sort()).toEqual(Object.keys(p.walls).sort());
    st().undo();
    expect(walls()).toHaveLength(10);
  });

  it('finds the rooms of a damaged plan even before it is mended', () => {
    const p = damaged();
    const faces = findFaces(p, L1);
    expect(roomOutline(faces, p.rooms.living.seed)).toBeDefined();
    expect(roomOutline(faces, p.rooms.store.seed)).toBeDefined();
  });

  it('leaves a clean plan alone', () => {
    for (const p of [sampleProject(), sampleHomes()]) {
      const copy = structuredClone(p);
      expect(tidyAllWalls(copy)).toBe(false);
      expect(copy.walls).toEqual(p.walls);
      st().load(p);
      expect(st().past).toHaveLength(0);
      expect(st().dirty).toBe(false);
    }
  });
});
