// Daylight for a home in Singapore: where the sun is at a given time of day, how strong it and
// the sky are in each kind of weather, and what colour they are. Pure maths in real units (lux,
// cd/m²), no renderer, so it can be unit-tested. The viewport turns the result into a sun light, a
// sky backdrop and, through the room probe, the sky light that comes in through the windows.
import type { Daylight } from '../model/types';
import { lightRgb, WB_NEUTRAL } from './color';

type Rgb = [number, number, number];

/** Singapore: 1.35° north of the equator. */
const LATITUDE = 1.35;
/**
 * The sun's declination used for every day: +12°, as in late April and mid August. The app has a
 * time of day but no date; with this value the sun passes a little north of overhead, so homes
 * facing any direction get a believable mix of sun and shade through the day. (Across a real year
 * it swings 23° either side.)
 */
const DECLINATION = 12;
/** Clock time at which the sun is highest. Singapore runs about an hour ahead of its sun. */
export const SOLAR_NOON = 13.08;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const lum = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The same colour at a given luminance. */
const atLuminance = (c: Rgb, y: number): Rgb => { const k = y / Math.max(1e-9, lum(c)); return [c[0] * k, c[1] * k, c[2] * k]; };

/** Where the sun is: degrees above the horizon, and compass bearing (0 = north, 90 = east). */
export function sunPosition(hour: number): { altitude: number; azimuth: number } {
  const H = rad(15 * (hour - SOLAR_NOON));
  const lat = rad(LATITUDE);
  const dec = rad(DECLINATION);
  const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
  const altitude = deg(Math.asin(Math.max(-1, Math.min(1, sinAlt))));
  // Measured from south, positive towards west; then turned to a compass bearing.
  const fromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat));
  const azimuth = (deg(fromSouth) + 180 + 360) % 360;
  return { altitude, azimuth };
}

/** Clock times of sunrise and sunset for the day modelled (about 7:00 am and 7:10 pm). */
export function sunriseSunset(): { sunrise: number; sunset: number } {
  const half = deg(Math.acos(-Math.tan(rad(LATITUDE)) * Math.tan(rad(DECLINATION)))) / 15;
  return { sunrise: SOLAR_NOON - half, sunset: SOLAR_NOON + half };
}

export interface DaylightState {
  /** Unit vector towards the sun, three.js space (x east, y up, z south when north is plan-up). */
  dir: Rgb;
  altitude: number;
  azimuth: number;
  /** Sunlight on a surface facing the sun, lux (0 when the sun is down or behind cloud). */
  direct: number;
  /** Sky light on open flat ground, lux. */
  diffuse: number;
  /** Linear RGB of the sunlight at unit luminance, white-balanced. */
  sunColor: Rgb;
  /** How blurred the sun's shadow edges are: 1 = crisp clear-sky sun, larger = hazy sun through thin cloud. */
  shadowSoftness: number;
  /** Sky straight up, at the horizon, and the ground and buildings below it: linear RGB in cd/m². */
  zenith: Rgb;
  horizon: Rgb;
  ground: Rgb;
  /** Extra brightness of the sky around the sun, cd/m² (0 when overcast or night). */
  sunGlow: Rgb;
  /** Clouds: how much of the sky they cover (0..1) and their colour in cd/m². */
  cloudCover: number;
  cloud: Rgb;
  /** 0 = night, 1 = full day; in between at dawn and dusk. */
  day: number;
}

/** Share of the sky covered by cloud, and how much direct sun gets through, per weather. */
const WEATHER = {
  sunny: { cover: 0.22, sun: 1, softness: 1 },
  partly: { cover: 0.55, sun: 0.5, softness: 2.2 },
  overcast: { cover: 1, sun: 0, softness: 1 },
} as const;

export const WEATHER_LABEL: Record<Daylight['weather'], string> = { sunny: 'Sunny', partly: 'Partly cloudy', overcast: 'Overcast' };

/**
 * The daylight at a time of day. `wbK` is the white point the view is balanced to: every colour is
 * given as the camera would record it.
 */
export function daylightState(d: Daylight, wbK = WB_NEUTRAL): DaylightState {
  const { altitude, azimuth } = sunPosition(d.hour);
  const w = WEATHER[d.weather];
  const b = rad(azimuth + d.northAngle);
  const alt = rad(altitude);
  const dir: Rgb = [Math.sin(b) * Math.cos(alt), Math.sin(alt), -Math.cos(b) * Math.cos(alt)];
  const s = Math.max(0, Math.sin(alt));
  // Civil twilight: the sky stays lit until the sun is about 6° under the horizon.
  const twilight = clamp01((altitude + 6) / 6);
  const day = altitude > 0 ? 1 : twilight * twilight * 0.6;

  // Direct sun through the atmosphere (air mass by Kasten and Young; clear humid tropical air).
  let direct = 0;
  if (altitude > 0.3 && w.sun > 0) {
    const airMass = 1 / (s + 0.50572 * Math.pow(altitude + 6.07995, -1.6364));
    direct = 120000 * Math.pow(0.72, Math.pow(airMass, 0.678)) * w.sun * clamp01((altitude - 0.3) / 2);
  }
  // Sky light on the ground. Thin bright cloud scatters more light down than a clear blue sky does.
  const clear = 11000 * Math.pow(s, 0.5) + 3500 * s;
  const cloudy = 24000 * (0.15 + 0.85 * s);
  const skyDay = d.weather === 'sunny' ? clear : d.weather === 'partly' ? mix(clear, cloudy, 0.6) : cloudy;
  const diffuse = (altitude > 0 ? skyDay : 0) + 350 * twilight * twilight * (altitude > 0 ? clamp01(1 - altitude / 4) : 1) + 0.6;

  // Colour of the sun: deep orange at the horizon, white once it is well up.
  const sunColor = lightRgb(2300 + 3300 * clamp01(Math.pow(s, 0.55) * 1.35), wbK);
  const wb = lightRgb(WB_NEUTRAL, wbK);
  const tint = (c: Rgb): Rgb => [c[0] * wb[0], c[1] * wb[1], c[2] * wb[2]];

  // Sky colours at unit luminance, then scaled so the whole sky gives `diffuse` on the ground
  // (a uniform sky of luminance L gives π·L lux).
  const blueZenith: Rgb = [0.2, 0.42, 1.0];
  const blueHorizon: Rgb = [0.62, 0.8, 1.0];
  const greyZenith: Rgb = [0.92, 0.96, 1.0];
  const greyHorizon: Rgb = [0.86, 0.9, 0.96];
  const grey = d.weather === 'sunny' ? 0 : d.weather === 'partly' ? 0.45 : 1;
  // Low sun warms the horizon; after sunset it is a fading orange band under a deep blue sky.
  const low = clamp01(1 - altitude / 14) * (d.weather === 'overcast' ? 0.25 : 1);
  const warmHorizon: Rgb = [1.0, 0.56, 0.3];
  const duskZenith: Rgb = [0.1, 0.16, 0.5];
  let zen = mix3(blueZenith, greyZenith, grey);
  let hor = mix3(blueHorizon, greyHorizon, grey);
  hor = mix3(hor, warmHorizon, low * 0.75);
  zen = mix3(zen, duskZenith, clamp01(-altitude / 5 + 0.2) * low);
  const L = diffuse / Math.PI;
  // A clear sky is brighter towards the horizon; an overcast one is brightest overhead.
  const zenithGain = mix(0.75, 1.25, grey);
  const horizonGain = mix(1.35, 0.7, grey);
  let zenith = atLuminance(tint(zen), L * zenithGain);
  let horizon = atLuminance(tint(hor), L * horizonGain);

  // Night: the sky over a city never goes black; it holds a dull glow from street lighting.
  const nightZenith = tint([0.012, 0.016, 0.03]);
  const nightHorizon = tint([0.07, 0.055, 0.045]);
  zenith = [zenith[0] + nightZenith[0], zenith[1] + nightZenith[1], zenith[2] + nightZenith[2]];
  horizon = [horizon[0] + nightHorizon[0], horizon[1] + nightHorizon[1], horizon[2] + nightHorizon[2]];

  // What is below the horizon: trees, roads and other blocks, lit by the same sun and sky.
  const groundLit = (0.16 * (diffuse + direct * s)) / Math.PI;
  const ground = atLuminance(tint([0.42, 0.44, 0.36]), groundLit + 0.02);

  const sunGlow = atLuminance(sunColor, direct > 0 ? L * 2.2 : 0);
  // Clouds are lit by the sun from above: brighter than the blue around them, grey when thick.
  const cloudBase = mix3([1, 1, 1], greyHorizon, grey);
  const cloudTint = mix3(cloudBase, warmHorizon, low * 0.6);
  const cloud = atLuminance(tint(cloudTint), L * mix(2.4, 1.1, grey));

  return {
    dir, altitude, azimuth, direct, diffuse, sunColor, shadowSoftness: w.softness,
    zenith, horizon, ground, sunGlow, cloudCover: w.cover, cloud, day,
  };
}

/** Quick picks for the time-of-day control. */
export const TIME_PRESETS = [
  { label: 'Morning', hour: 9 },
  { label: 'Noon', hour: 13 },
  { label: 'Afternoon', hour: 16 },
  { label: 'Sunset', hour: 18.75 },
  { label: 'Night', hour: 21 },
] as const;

export function formatHour(h: number) {
  const total = Math.round(h * 60) % (24 * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`;
}

/** The eight compass points, for telling the user which way a bearing faces. */
export function compassPoint(bearing: number): string {
  const names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return names[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];
}
