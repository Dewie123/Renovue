import { describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { useProject } from './store';
import { setWallLength } from './commands';
import { solvePlan } from '../geometry/plan';
import { dist, dot, norm, sub } from '../geometry/vec';
import { evaluate } from '../ui/NumberField';

const L1 = 'level-1';

describe('setWallLength', () => {
  it('lengthens a wall without skewing the walls that meet its end', () => {
    useProject.getState().load(sampleProject());
    const before = structuredClone(useProject.getState().project.walls);
    const w = before['w-top-l'];
    const L0 = dist(w.a, w.b);
    setWallLength('w-top-l', L0 + 300);
    const after = useProject.getState().project.walls;
    expect(dist(after['w-top-l'].a, after['w-top-l'].b)).toBeCloseTo(L0 + 300, 6);
    // Every wall keeps its direction (no wall turned diagonal).
    for (const id of Object.keys(before)) {
      const d0 = norm(sub(before[id].b, before[id].a));
      const d1 = norm(sub(after[id].b, after[id].a));
      expect(Math.abs(dot(d0, d1))).toBeCloseTo(1, 6);
    }
    // One undo step restores it.
    useProject.getState().undo();
    expect(useProject.getState().project.walls['w-top-l'].b).toEqual(w.b);
  });

  it('face length tracks the centre line 1:1 at square corners', () => {
    useProject.getState().load(sampleProject());
    const face = () => {
      const s = solvePlan(useProject.getState().project, L1).walls.get('w-top-l')!;
      return Math.abs(s.leftRange[1] - s.leftRange[0]);
    };
    const f0 = face();
    const w = useProject.getState().project.walls['w-top-l'];
    setWallLength('w-top-l', dist(w.a, w.b) + 4200 - f0);
    expect(face()).toBeCloseTo(4200, 3);
  });
});

describe('number field parsing', () => {
  it('accepts numbers and simple arithmetic', () => {
    expect(evaluate('4200')).toBe(4200);
    expect(evaluate('4,200')).toBe(4200);
    expect(evaluate('3600+150')).toBe(3750);
    expect(evaluate('2400/2')).toBe(1200);
    expect(evaluate('2*(100+50)')).toBe(300);
    expect(evaluate('-12.5')).toBe(-12.5);
  });
  it('rejects empty or invalid text', () => {
    expect(evaluate('')).toBeNull();
    expect(evaluate('abc')).toBeNull();
    expect(evaluate('4+')).toBeNull();
    expect(evaluate('(4')).toBeNull();
  });
});
