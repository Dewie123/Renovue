import { describe, expect, it } from 'vitest';
import { castGains, exposureFromMetering } from './metering';
import { lowerTier } from './quality';

describe('exposure from the room probe', () => {
  it('places the bright walls just under white', () => {
    // A room whose walls measure 50 cd/m²: on screen they should land at about 0.62.
    const e = exposureFromMetering({ mean: 20, bright: 50, cast: [1, 1, 1] });
    expect(50 * e).toBeCloseTo(0.62, 5);
  });

  it('does not push a dark-panelled room up until its lamps burn out', () => {
    // Bright percentile barely above the mean: the mean limit takes over.
    const e = exposureFromMetering({ mean: 40, bright: 45, cast: [1, 1, 1] });
    expect(40 * e).toBeCloseTo(0.42, 5);
    expect(45 * e).toBeLessThan(0.62);
  });

  it('halves when the room is twice as bright', () => {
    const a = exposureFromMetering({ mean: 20, bright: 50, cast: [1, 1, 1] });
    const b = exposureFromMetering({ mean: 40, bright: 100, cast: [1, 1, 1] });
    expect(b).toBeCloseTo(a / 2, 8);
  });
});

describe('automatic white balance', () => {
  const lum = (g: [number, number, number]) => 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];

  it('leaves a neutral room alone', () => {
    const g = castGains({ mean: 1, bright: 1, cast: [3, 3, 3] });
    for (const c of g) expect(c).toBeCloseTo(1, 6);
  });

  it('cools a warm cast, only in part, and keeps brightness', () => {
    const cast: [number, number, number] = [1.3, 1.0, 0.6];
    const g = castGains({ mean: 1, bright: 1, cast });
    expect(g[0]).toBeLessThan(1);
    expect(g[2]).toBeGreaterThan(1);
    expect(lum(g)).toBeCloseTo(1, 6);
    // Still warm afterwards: the correction is partial, so a room meant to be warm stays warm.
    expect(cast[0] * g[0]).toBeGreaterThan(cast[2] * g[2]);
  });

  it('limits the correction for a strongly coloured room', () => {
    const g = castGains({ mean: 1, bright: 1, cast: [5, 1, 0.05] });
    expect(g[2] / g[1]).toBeLessThan(2.2);
  });

  it('ignores an unusable reading', () => {
    expect(castGains({ mean: 0, bright: 0, cast: [0, 0, 0] })).toEqual([1, 1, 1]);
  });
});

describe('quality tiers', () => {
  it('steps down one tier at a time and stops at low', () => {
    expect(lowerTier('high')).toBe('medium');
    expect(lowerTier('medium')).toBe('low');
    expect(lowerTier('low')).toBeNull();
  });
});
