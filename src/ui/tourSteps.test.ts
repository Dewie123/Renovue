import { describe, expect, it } from 'vitest';
import { TOUR_STEPS, wantsTour } from './tourSteps';

describe('the guided tour', () => {
  it('has ten steps, each with something to say and something to point at', () => {
    expect(TOUR_STEPS).toHaveLength(10);
    for (const s of TOUR_STEPS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.body.length).toBeGreaterThan(0);
      expect(s.targets.length).toBeGreaterThan(0);
      for (const t of s.targets) expect(t.length).toBeGreaterThan(0);
    }
  });

  it('shows the reference board and the compare button, and ends at the community', () => {
    const board = TOUR_STEPS.find((s) => s.show?.board);
    expect(board?.targets.some((t) => t.includes('.refboard'))).toBe(true);
    const compare = TOUR_STEPS.find((s) => s.targets.includes('[data-tour="compare"]'));
    expect(compare?.show?.panel).toBe('presets');
    const last = TOUR_STEPS[TOUR_STEPS.length - 1];
    expect(last.targets).toContain('[data-tour="menu-community"]');
    expect(last.link?.url).toBe('https://www.reddit.com/r/Renovue/');
    // The board comes before drawing, and comparing comes after presets.
    expect(TOUR_STEPS.indexOf(board!)).toBeLessThan(TOUR_STEPS.findIndex((s) => s.targets.includes('[data-tour="tool-wall"]')));
    expect(TOUR_STEPS.indexOf(compare!)).toBe(TOUR_STEPS.findIndex((s) => s.targets.includes('.sidepanel')) + 1);
  });

  it('starts by itself only on a computer where the app has never been used', () => {
    expect(wantsTour({ seen: false, used: false })).toBe(true);
    // An update brings the tour to someone who already works in the app: they are not interrupted.
    expect(wantsTour({ seen: false, used: true })).toBe(false);
    expect(wantsTour({ seen: true, used: false })).toBe(false);
    expect(wantsTour({ seen: true, used: true })).toBe(false);
  });
});
