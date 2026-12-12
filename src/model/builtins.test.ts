import { describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { Project, type BuiltIn } from './types';
import {
  CATALOGUE, centreOf, convexOverlap, createBuiltin, footprint, freeRunAt, frameOf, movedTo, param, rotated90, snapToWall, splitLeaves,
} from './builtins';
import { solvePlan } from '../geometry/plan';

const L1 = 'level-1';
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 3);
  expect(a.y).toBeCloseTo(b.y, 3);
};

const unit = (over: Partial<BuiltIn> = {}): BuiltIn => ({
  id: 'u', levelId: L1, kind: 'kitchen-base', name: '', position: { x: 0, y: 0 }, rotation: 0, width: 1000, depth: 600, height: 900,
  elevation: 0, materials: {}, params: {}, phase: 'new', ...over,
});

describe('built-in frame and footprint', () => {
  it('rotation 0: width along +x, front facing +y (down the plan)', () => {
    const fp = footprint(unit({ position: { x: 100, y: 200 } }));
    close(fp[0], { x: 100, y: 200 });
    close(fp[1], { x: 1100, y: 200 });
    close(fp[2], { x: 1100, y: 800 });
    close(fp[3], { x: 100, y: 800 });
  });

  it('rotation 90: width along +y, front facing −x', () => {
    const { u, f } = frameOf(90);
    close(u, { x: 0, y: 1 });
    close(f, { x: -1, y: 0 });
    const fp = footprint(unit({ position: { x: 6955, y: 4400 }, rotation: 90, width: 2500 }));
    close(fp[1], { x: 6955, y: 6900 });
    close(fp[2], { x: 6355, y: 6900 });
  });

  it('rotating 90° keeps the centre', () => {
    const b = unit({ position: { x: 500, y: 500 }, width: 1800, depth: 600 });
    const r = rotated90(b);
    expect(r.rotation).toBe(90);
    close(centreOf({ ...b, ...r }), centreOf(b));
  });

  it('splits fronts into leaves no wider than 600', () => {
    expect(splitLeaves(0, 1700)).toHaveLength(3);
    expect(splitLeaves(0, 600)).toHaveLength(1);
    expect(splitLeaves(0, 601)).toHaveLength(2);
    expect(splitLeaves(0, 900, 600, 4)).toHaveLength(4);
  });

  it('separating-axis overlap ignores touching edges', () => {
    const a = footprint(unit());
    expect(convexOverlap(a, footprint(unit({ position: { x: 1000, y: 0 } })))).toBe(false);
    expect(convexOverlap(a, footprint(unit({ position: { x: 990, y: 0 } })))).toBe(true);
    expect(convexOverlap(a, footprint(unit({ position: { x: 500, y: 300 }, rotation: 45 })))).toBe(true);
  });

  it('every catalogue entry has sane defaults', () => {
    for (const c of CATALOGUE) {
      expect(c.width).toBeGreaterThan(0);
      expect(c.depth).toBeGreaterThan(0);
      expect(c.slots.length).toBeGreaterThan(0);
      for (const p of c.params) if (p.type === 'select') expect(p.options!.map((o) => o[0])).toContain(p.default);
    }
  });
});

describe('wall snapping', () => {
  const p = sampleProject();
  const solved = solvePlan(p, L1).walls;

  it('snaps back-against the kitchen side of the bathroom partition', () => {
    // w-bath runs x = 7000 (90 thick); its L face (kitchen) is at x = 6955.
    const s = snapToWall(p, L1, { x: 6700, y: 5500 }, 900, 350, 300, solved)!;
    expect(s.wallId).toBe('w-bath');
    expect(s.side).toBe('L');
    expect(s.rotation).toBeCloseTo(90);
    close(s.position, { x: 6955, y: 5050 });
  });

  it('snaps to the bathroom side and turns to face the bathroom', () => {
    const s = snapToWall(p, L1, { x: 7300, y: 5500 }, 380, 540, 300, solved)!;
    expect(s.wallId).toBe('w-bath');
    expect(s.side).toBe('R');
    const f = frameOf(s.rotation).f;
    close(f, { x: 1, y: 0 });
    expect(s.position.x).toBeCloseTo(7045);
  });

  it('keeps the unit on the face (clamped at the corner)', () => {
    const s = snapToWall(p, L1, { x: 6700, y: 6890 }, 900, 600, 300, solved)!;
    const fp = footprint({ position: s.position, rotation: s.rotation, width: 900, depth: 600 });
    expect(Math.max(...fp.map((q) => q.y))).toBeLessThanOrEqual(6900 + 1e-6);
  });

  it('does not snap far from walls', () => {
    expect(snapToWall(p, L1, { x: 2500, y: 3500 }, 900, 600, 300, solved)).toBeNull();
    const b = movedTo(p, unit(), { x: 2500, y: 3500 }, 300, solved);
    expect(b.wallId).toBeUndefined();
    close(centreOf({ ...unit(), ...b }), { x: 2500, y: 3500 });
  });

  it('finds the free run between openings', () => {
    // w-mid-b (kitchen side R): opening 4800–6000 from y = 3800, i.e. along 1000–2200.
    const ws = solved.get('w-mid-b')!;
    const run = freeRunAt(ws, 'R', 300, 900)!;
    expect(run[0]).toBeCloseTo(45);
    expect(run[1]).toBeCloseTo(1000 - 50);
    expect(freeRunAt(ws, 'R', 1500, 900)).toBeNull();
  });

  it('a kitchen base run fills the free wall length, capped at 3 m', () => {
    const b = createBuiltin('kitchen-base', L1, { x: 6800, y: 5300 }, p, 'k', 300, solved);
    expect(b.wallId).toBe('w-bath');
    expect(b.width).toBe(3000); // the face is 3055 long
    const b2 = createBuiltin('kitchen-base', L1, { x: 5200, y: 4300 }, p, 'k2', 300, solved);
    expect(b2.wallId).toBe('w-mid-b');
    expect(b2.width).toBe(905); // 3845 .. 4750 (door frame allowance)
    expect(param<number>(b2, 'sinkAt')).toBeLessThan(b2.width);
  });
});

describe('schema', () => {
  it('old project files without built-ins still load', () => {
    const p = sampleProject() as Partial<Project>;
    delete p.builtins;
    const parsed = Project.parse(JSON.parse(JSON.stringify(p)));
    expect(parsed.builtins).toEqual({});
  });

  it('built-ins round-trip with defaults filled in', () => {
    const p = sampleProject();
    const raw = JSON.parse(JSON.stringify(p));
    delete raw.builtins['b-bath-wc'].params;
    delete raw.builtins['b-bath-wc'].materials;
    const parsed = Project.parse(raw);
    expect(parsed.builtins['b-bath-wc'].params).toEqual({});
    expect(param<string>(parsed.builtins['b-bath-wc'], 'type')).toBe('wall-hung');
  });
});

describe('refuse chute (Others)', () => {
  it('is in the catalogue under Others, the size of an HDB chute, floor to ceiling', () => {
    const c = CATALOGUE.find((e) => e.kind === 'refuse-chute')!;
    expect(c.group).toBe('Others');
    expect([c.width, c.depth, c.height, c.elevation]).toEqual([700, 700, 2600, 0]);
    expect(c.loose).toBeFalsy();
    expect(c.solid).toBe(true);
  });
});
