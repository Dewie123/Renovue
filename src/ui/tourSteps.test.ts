import { describe, expect, it } from 'vitest';
import { TOUR_STEPS, wantsTour } from './tourSteps';

describe('the guided tour', () => {
  it('has eight steps, each with something to say and something to point at', () => {
    expect(TOUR_STEPS).toHaveLength(8);
    for (const s of TOUR_STEPS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.body.length).toBeGreaterThan(0);
      expect(s.targets.length).toBeGreaterThan(0);
      for (const t of s.targets) expect(t).toMatch(/^\[data-tour="[a-z0-9-]+"\]$/);
    }
  });

  it('starts by itself only on a computer where the app has never been used', () => {
    expect(wantsTour({ seen: false, used: false })).toBe(true);
    // An update brings the tour to someone who already works in the app: they are not interrupted.
    expect(wantsTour({ seen: false, used: true })).toBe(false);
    expect(wantsTour({ seen: true, used: false })).toBe(false);
    expect(wantsTour({ seen: true, used: true })).toBe(false);
  });
});
