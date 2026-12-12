import { describe, expect, it } from 'vitest';
import { castGains, exposureFromMetering, withWorkLight, workLightLux, workLightShare, WORK_LIGHT_LUMINANCE } from './metering';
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

describe('the work light of a room with no light of its own', () => {
  const read = (bright: number, mean = bright * 0.9) => ({ mean, bright, cast: [1, 1, 1] as [number, number, number] });

  it('leaves a room with windows or lamps alone', () => {
    // 22 cd/m² is the dimmest room of the sample homes (a bedroom of the evening one).
    for (const b of [22, 67, 400, 2800]) {
      expect(workLightLux(read(b))).toBe(0);
      expect(workLightShare(read(b))).toBe(0);
      expect(withWorkLight(read(b))).toEqual(read(b));
    }
  });

  it('keeps the exposure of an unlit room bounded, however little the meter reads', () => {
    // The bug: a sealed room read less on every probe, and one over the reading ran away to white.
    const limit = 0.62 / WORK_LIGHT_LUMINANCE;
    for (const b of [8.9, 1.5, 0.01, 1e-9, 0, NaN]) {
      const e = exposureFromMetering(withWorkLight(read(b)));
      expect(Number.isFinite(e)).toBe(true);
      expect(e).toBeLessThanOrEqual(limit + 1e-12);
      expect(e).toBeGreaterThan(limit * 0.6);
    }
  });

  it('lights a pale wall of a black room to the work level, and fades out as the room gains light', () => {
    // Ambient E lux on a wall of reflectance 0.8 has luminance 0.8 E / pi.
    expect((0.8 * workLightLux(read(0))) / Math.PI).toBeCloseTo(WORK_LIGHT_LUMINANCE, 6);
    expect((0.8 * workLightLux(read(5))) / Math.PI + 5).toBeCloseTo(WORK_LIGHT_LUMINANCE, 6);
    expect(workLightLux(read(11.9))).toBeLessThan(workLightLux(read(5)));
    expect(workLightShare(read(0))).toBe(1);
    expect(workLightShare(read(6))).toBeCloseTo(0.5, 6);
  });

  it('has no jump in exposure where it switches off', () => {
    const below = exposureFromMetering(withWorkLight(read(WORK_LIGHT_LUMINANCE - 1e-6)));
    const above = exposureFromMetering(withWorkLight(read(WORK_LIGHT_LUMINANCE + 1e-6)));
    expect(below).toBeCloseTo(above, 5);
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
