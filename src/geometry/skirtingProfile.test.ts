import { describe, expect, it } from 'vitest';
import { skirtingProfile, type SkirtingProfile } from './skirtingProfile';
import { Project } from '../model/types';
import { sampleProject } from '../model/sample';

describe('skirting profiles', () => {
  const profiles: SkirtingProfile[] = ['flat', 'bevel', 'round', 'classic'];

  it('every profile starts at the floor on the face and ends at the wall at full height', () => {
    for (const p of profiles) {
      const pts = skirtingProfile(p, 12, 80);
      expect(pts[0]).toEqual([12, 0]);
      const last = pts[pts.length - 1];
      expect(last[0]).toBeCloseTo(0, 6);
      expect(last[1]).toBeCloseTo(80, 6);
    }
  });

  it('never leaves the board: 0..thickness out from the wall, 0..height up', () => {
    for (const p of profiles) {
      for (const [h, d] of [[60, 10], [80, 12], [150, 18], [30, 25]]) {
        for (const [o, y] of skirtingProfile(p, d, h)) {
          expect(o).toBeGreaterThanOrEqual(-1e-6);
          expect(o).toBeLessThanOrEqual(d + 1e-6);
          expect(y).toBeGreaterThanOrEqual(-1e-6);
          expect(y).toBeLessThanOrEqual(h + 1e-6);
        }
      }
    }
  });

  it('the shaped profiles only rise (no undercut that would show a gap)', () => {
    for (const p of profiles) {
      const pts = skirtingProfile(p, 12, 100);
      for (let i = 1; i < pts.length; i++) expect(pts[i][1]).toBeGreaterThanOrEqual(pts[i - 1][1] - 1e-6);
    }
  });
});

describe('skirting in saved projects', () => {
  it('a room saved before profiles existed opens with the square profile', () => {
    const raw = JSON.parse(JSON.stringify(sampleProject()));
    for (const r of Object.values(raw.rooms) as { skirting: Record<string, unknown> }[]) delete r.skirting.profile;
    const p = Project.parse(raw);
    for (const r of Object.values(p.rooms)) expect(r.skirting.profile).toBe('flat');
  });
});
