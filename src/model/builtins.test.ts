import { describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { checkProject } from './rules';
import { galleyGap } from './builtinRules';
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

describe('built-in design checks', () => {
  it('the sample built-ins raise no warnings or errors', () => {
    const issues = checkProject(sampleProject(), L1).filter((i) => i.id.startsWith('bi-'));
    expect(issues).toEqual([]);
  });

  it('flags a unit in a door swing and in a doorway', () => {
    const p = sampleProject();
    // Bathroom door on w-cross-r at x 7625–8375 swings into the bathroom (y > 3845).
    p.builtins.x = unit({ id: 'x', kind: 'vanity', position: { x: 7700, y: 3845 }, width: 600, depth: 450, elevation: 350, height: 500 });
    expect(checkProject(p, L1).map((i) => i.id)).toContain('bi-swing-x-o-bath');
    p.builtins.x = unit({ id: 'x', kind: 'shoe-cabinet', position: { x: 7700, y: 3755 - 380 }, width: 600, depth: 380, height: 1000 });
    expect(checkProject(p, L1).map((i) => i.id)).toContain('bi-door-x-o-bath');
  });

  it('flags low wall cabinets, units taller than the room and cutting into walls', () => {
    const p = sampleProject();
    p.builtins['b-kit-wall1'].elevation = 1200;
    p.builtins['b-bed-wardrobe'].height = 2700;
    p.builtins['b-liv-shoe'].position.x = 20;
    const ids = checkProject(p, L1).map((i) => i.id);
    expect(ids).toContain('bi-low-b-kit-wall1');
    expect(ids).toContain('bi-ceil-b-bed-wardrobe');
    expect(ids.some((id) => id.startsWith('bi-wall-b-liv-shoe'))).toBe(true);
  });

  it('flags a hob under a window', () => {
    const p = sampleProject();
    // A run on the kitchen window wall (w-bot-m, face y = 6900, window x 5400–6600), hob centred under it.
    p.builtins.h = unit({ id: 'h', position: { x: 6300, y: 6900 }, rotation: 180, width: 1200, params: { hob: 'gas-2', hobAt: 300, sink: 'none' } });
    expect(checkProject(p, L1).map((i) => i.id)).toContain('bi-hobwin-h-o-win-kitchen');
  });

  it('measures galley clearance between facing runs', () => {
    const a = unit({ id: 'a', position: { x: 0, y: 0 }, rotation: 0, width: 2000 });
    const b = unit({ id: 'b', position: { x: 2000, y: 1500 }, rotation: 180, width: 2000 });
    // Fronts (incl. 25 mm overhang) at y = 625 and y = 875.
    expect(galleyGap(a, b)).toBeCloseTo(250);
    expect(galleyGap(a, unit({ position: { x: 5000, y: 1500 }, rotation: 180 }))).toBeNull();
    expect(galleyGap(a, unit({ position: { x: 0, y: 1500 } }))).toBeNull();
  });

  it('flags overlapping built-ins and wet fittings outside wet rooms', () => {
    const p = sampleProject();
    p.builtins.w = unit({ id: 'w', kind: 'wc', position: { x: 2000, y: 3000 }, width: 380, depth: 540, height: 400 });
    p.builtins.v = unit({ id: 'v', kind: 'shoe-cabinet', position: { x: 2100, y: 3100 }, width: 600, depth: 380, height: 1000 });
    const issues = checkProject(p, L1);
    expect(issues.find((i) => i.id === 'bi-wet-w')?.severity).toBe('info');
    expect(issues.some((i) => i.id === 'bi-ovl-w-v' || i.id === 'bi-ovl-v-w')).toBe(true);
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
