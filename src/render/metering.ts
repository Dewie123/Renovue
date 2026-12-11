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
