import { describe, expect, it } from 'vitest';
import { sampleProject } from '../model/sample';
import { findFaces, openSpans, roomOutline, solvePlan } from './plan';
import { polygonArea } from './vec';

describe('spaces with walls but no ceiling', () => {
  const wall = (id: string, a: [number, number], b: [number, number], height = 2600) => ({
    id, levelId: 'level-1', a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, thickness: 100, height, type: 'lightweight' as const, phase: 'existing' as const, noHack: false,
  });
  const withWalls = (...ws: ReturnType<typeof wall>[]) => ({ ...sampleProject(), walls: Object.fromEntries(ws.map((w) => [w.id, w])), rooms: {}, openings: {} });
  const spans = (p: ReturnType<typeof withWalls>, roomSeeds: { x: number; y: number }[] = []) => {
    const faces = findFaces(p, 'level-1');
    return openSpans(p, 'level-1', 'proposed', faces, roomSeeds.map((s) => roomOutline(faces, s)!));
  };
  const area = (poly: { x: number; y: number }[]) => Math.abs(polygonArea(poly)) / 1e6;

  it('roofs over a room whose walls do not close yet', () => {
    const p = withWalls(wall('a', [0, 0], [5000, 0]), wall('b', [5000, 0], [5000, 4000], 2800), wall('c', [5000, 4000], [0, 4000]));
    const s = spans(p);
    expect(s).toHaveLength(1);
    expect(area(s[0].poly)).toBeCloseTo(20, 6);
    expect(s[0].height).toBe(2800);
  });

  it('roofs over an enclosed space that has no name, and not one that has', () => {
    const box = [wall('a', [0, 0], [5000, 0]), wall('b', [5000, 0], [5000, 4000]), wall('c', [5000, 4000], [0, 4000]), wall('d', [0, 4000], [0, 0])];
    expect(spans(withWalls(...box)).map((s) => area(s.poly))).toEqual([20]);
    expect(spans(withWalls(...box), [{ x: 2500, y: 2000 }])).toEqual([]);
  });

  it('roofs an open room built against a closed one, and leaves a single stub wall alone', () => {
    const p = withWalls(
      wall('a', [0, 0], [5000, 0]), wall('b', [5000, 0], [5000, 4000]), wall('c', [5000, 4000], [0, 4000]), wall('d', [0, 4000], [0, 0]),
      wall('e', [5000, 0], [8000, 0]), wall('f', [8000, 0], [8000, 4000]), // two walls of the room next door
      wall('stub', [-3000, 9000], [-1000, 9000]),
    );
    const s = spans(p, [{ x: 2500, y: 2000 }]);
    expect(s).toHaveLength(1);
    expect(area(s[0].poly)).toBeCloseTo(6, 6); // the triangle those two walls span
  });
});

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
