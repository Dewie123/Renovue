import { describe, expect, it } from 'vitest';
import { compassPoint, daylightState, formatHour, SOLAR_NOON, sunPosition, sunriseSunset } from './daylight';
import type { Daylight } from '../model/types';

const at = (hour: number, weather: Daylight['weather'] = 'sunny', northAngle = 0) => daylightState({ hour, weather, northAngle });

describe('sun position for Singapore', () => {
  it('is highest at solar noon, a little north of overhead', () => {
    const noon = sunPosition(SOLAR_NOON);
    expect(noon.altitude).toBeGreaterThan(78);
    expect(noon.altitude).toBeLessThan(81);
    expect(Math.min(noon.azimuth, 360 - noon.azimuth)).toBeLessThan(1); // due north
    expect(sunPosition(SOLAR_NOON - 1).altitude).toBeLessThan(noon.altitude);
    expect(sunPosition(SOLAR_NOON + 1).altitude).toBeLessThan(noon.altitude);
  });

  it('rises in the east around 7 am and sets in the west around 7 pm', () => {
    const { sunrise, sunset } = sunriseSunset();
    expect(sunrise).toBeGreaterThan(6.8);
    expect(sunrise).toBeLessThan(7.3);
    expect(sunset).toBeGreaterThan(18.9);
    expect(sunset).toBeLessThan(19.4);
    expect(Math.abs(sunPosition(sunrise).altitude)).toBeLessThan(0.5);
    const morning = sunPosition(9);
    expect(morning.azimuth).toBeGreaterThan(45);
    expect(morning.azimuth).toBeLessThan(100);
    expect(morning.altitude).toBeGreaterThan(20);
    const evening = sunPosition(17.5);
    expect(evening.azimuth).toBeGreaterThan(260);
    expect(evening.azimuth).toBeLessThan(315);
    expect(sunPosition(22).altitude).toBeLessThan(-20);
  });
});

describe('daylight state', () => {
  it('points the sun east in the morning, and turns with the compass', () => {
    const m = at(9);
    expect(m.dir[0]).toBeGreaterThan(0.5); // +x is east when north is plan-up
    expect(m.dir[1]).toBeGreaterThan(0);
    expect(Math.hypot(...m.dir)).toBeCloseTo(1, 6);
    // North turned to plan-right: east is now plan-down (+z).
    const turned = at(9, 'sunny', 90);
    expect(turned.dir[2]).toBeGreaterThan(0.5);
    expect(turned.dir[1]).toBeCloseTo(m.dir[1], 9);
  });

  it('gives strong sun at midday, none at night or under overcast', () => {
    expect(at(13).direct).toBeGreaterThan(70000);
    expect(at(13).direct).toBeLessThan(110000);
    expect(at(21).direct).toBe(0);
    expect(at(13, 'overcast').direct).toBe(0);
    expect(at(13, 'partly').direct).toBeGreaterThan(0);
    expect(at(13, 'partly').direct).toBeLessThan(at(13).direct);
    expect(at(8).direct).toBeLessThan(at(11).direct);
  });

  it('has a bright sky by day and a nearly dark one at night', () => {
    expect(at(13).diffuse).toBeGreaterThan(8000);
    expect(at(13, 'overcast').diffuse).toBeGreaterThan(at(13).diffuse);
    expect(at(22).diffuse).toBeLessThan(2);
    expect(at(22).day).toBe(0);
    expect(at(12).day).toBe(1);
    // Dusk sits in between and fades steadily.
    const dusk = [19.2, 19.3, 19.4, 19.5].map((h) => at(h).diffuse);
    for (let i = 1; i < dusk.length; i++) expect(dusk[i]).toBeLessThanOrEqual(dusk[i - 1]);
    expect(dusk[0]).toBeGreaterThan(at(22).diffuse);
  });

  it('makes low sun warm and high sun white', () => {
    const low = at(18.6).sunColor;
    const high = at(13).sunColor;
    expect(low[0] / low[2]).toBeGreaterThan(2 * (high[0] / high[2]));
  });

  it('never produces a negative or non-finite colour, at any hour or weather', () => {
    for (const w of ['sunny', 'partly', 'overcast'] as const) {
      for (let h = 0; h <= 24; h += 0.25) {
        const d = at(h, w);
        for (const c of [d.zenith, d.horizon, d.ground, d.sunGlow, d.cloud, d.sunColor]) {
          for (const v of c) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); }
        }
        expect(d.direct).toBeGreaterThanOrEqual(0);
        expect(d.diffuse).toBeGreaterThan(0);
      }
    }
  });
});

describe('labels', () => {
  it('formats the time and names the compass points', () => {
    expect(formatHour(9.5)).toBe('9:30 am');
    expect(formatHour(13)).toBe('1:00 pm');
    expect(formatHour(0)).toBe('12:00 am');
    expect(formatHour(18.75)).toBe('6:45 pm');
    expect(compassPoint(0)).toBe('north');
    expect(compassPoint(-90)).toBe('west');
    expect(compassPoint(135)).toBe('south-east');
  });
});
