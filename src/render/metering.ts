// Reading the room probe like a light meter: exposure and automatic white balance. Pure maths, no
// renderer, so it can be unit-tested.

export interface Metering {
  /** Mean luminance of the room, scene units (cd/m² when lights are in lumens). */
  mean: number;
  /** Luminance that 85 % of the room is darker than: the bright walls and ceiling, not the lamps. */
  bright: number;
  /** Mean colour of the room (linear RGB, any scale): the cast its light and surfaces give it. */
  cast: [number, number, number];
}

/**
 * Exposure (the renderer's multiplier) from a probe reading. The bright surfaces of the room, which in
 * a home are the pale walls and ceiling, are placed just under white, the way a person sees a white
 * wall as white in any light. A floor on the mean keeps a dark-panelled room from being pushed up until
 * its lamps burn out.
 */
export function exposureFromMetering(m: Metering): number {
  const byBright = 0.62 / Math.max(1e-6, m.bright);
  const byMean = 0.42 / Math.max(1e-6, m.mean);
  return Math.min(byBright, byMean);
}

/**
 * The work light. A room with no window and no lamp is black, and a black 3D view is no use to someone
 * who has just drawn the room and not fitted it out yet. Below this luminance on its bright surfaces
 * (cd/m²: a white wall under about 50 lux) the view tops the room up with plain, even, white light to
 * this level. The top-up shrinks as the room gains light of its own and is nothing above the level,
 * so a room with windows or lamps is not touched.
 *
 * It is also what keeps the exposure bounded. Without it, the exposure of an unlit room was one over
 * a reading of nearly nothing: it climbed on every reading until anything the sun did reach, such as
 * the whole home once the ceilings are hidden, was plain white.
 */
export const WORK_LIGHT_LUMINANCE = 12;
/** Reflectance of the pale wall the work light is sized for. */
const WORK_LIGHT_WALL = 0.8;

/** How much luminance the work light has to add to this room, cd/m². */
function workLightShortfall(m: Metering): number {
  const bright = Number.isFinite(m.bright) ? Math.max(0, m.bright) : 0;
  return Math.max(0, WORK_LIGHT_LUMINANCE - bright);
}

/** Even illuminance (lux, the intensity of an ambient light) the work light adds to this room. */
export function workLightLux(m: Metering): number {
  return (Math.PI * workLightShortfall(m)) / WORK_LIGHT_WALL;
}

/** Share of the room's light that is work light, 0 (none) to 1 (all of it). */
export function workLightShare(m: Metering): number {
  return workLightShortfall(m) / WORK_LIGHT_LUMINANCE;
}

/** The reading as it is once the work light is on: what the exposure is set from. */
export function withWorkLight(m: Metering): Metering {
  const add = workLightShortfall(m);
  const mean = Number.isFinite(m.mean) ? Math.max(0, m.mean) : 0;
  // An average surface is darker than the pale wall the light is sized for.
  return { mean: mean + add * 0.6, bright: add > 0 ? WORK_LIGHT_LUMINANCE : m.bright, cast: m.cast };
}

/**
 * Colour gains that take part of the room's overall cast out of the picture, as a camera's
 * automatic white balance and the eye both do: a room with an oak floor under warm lamps is
 * remembered as white-walled, not orange. Only part is removed and the gains are limited, so a
 * room that is meant to be coloured (terracotta walls) stays coloured. Luminance is unchanged.
 */
export function castGains(m: Metering, strength = 0.45): [number, number, number] {
  const [r, g, b] = m.cast;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (!(y > 0) || r <= 0 || g <= 0 || b <= 0) return [1, 1, 1];
  const lim = (v: number) => Math.min(1.45, Math.max(0.7, v));
  const gains = [r, g, b].map((c) => lim(Math.pow(y / c, strength)));
  const gy = 0.2126 * gains[0] + 0.7152 * gains[1] + 0.0722 * gains[2];
  return [gains[0] / gy, gains[1] / gy, gains[2] / gy];
}
