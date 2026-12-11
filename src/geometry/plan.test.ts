import { describe, expect, it } from 'vitest';
import { sampleProject } from '../model/sample';
import { findFaces, roomOutline, solvePlan } from './plan';
import { polygonArea } from './vec';

describe('plan solver', () => {
  const p = sampleProject();
  const faces = findFaces(p, 'level-1');

  it('finds every room as a closed face', () => {
    for (const r of Object.values(p.rooms)) expect(roomOutline(faces, r.seed), r.name).toBeDefined();
  });

  it('computes net (inside-finish) room areas', () => {
    const living = roomOutline(faces, p.rooms['r-living'].seed)!;
    // 5,000 x 7,000 centrelines; 200 mm RC outer walls and a 90 mm partition: (5000-100-45) x (7000-200)
    expect(living.areaM2).toBeCloseTo(((5000 - 100 - 45) * (7000 - 200)) / 1e6, 2);
    expect(Math.abs(polygonArea(living.inner)) / 1e6).toBeCloseTo(living.areaM2, 3);
  });

  it('measures wall lengths and face ranges', () => {
    const solved = solvePlan(p, 'level-1');
    const w = solved.walls.get('w-top-l')!;
    expect(w.length).toBe(5000);
    expect(w.openings.map((o) => o.id)).toContain('o-win-living');
  });
});
