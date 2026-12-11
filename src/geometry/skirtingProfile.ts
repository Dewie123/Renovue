// The cross-section of a skirting board, by profile. Pure geometry (no three.js) so it can be tested.

export type SkirtingProfile = 'flat' | 'bevel' | 'round' | 'classic';

/**
 * Cross-section of a skirting board from the floor up its face and back to the wall at the top:
 * points (distance out from the wall, height above the floor), mm.
 */
export function skirtingProfile(profile: SkirtingProfile, d: number, h: number): [number, number][] {
  if (profile === 'bevel') {
    const c = Math.min(d * 0.7, h * 0.3);
    return [[d, 0], [d, h - c], [d - c, h], [0, h]];
  }
  if (profile === 'round') {
    const r = Math.min(d, h * 0.3);
    const pts: [number, number][] = [[d, 0], [d, h - r]];
    for (let i = 1; i <= 6; i++) {
      const t = (i / 6) * (Math.PI / 2);
      pts.push([d - r + r * Math.cos(t), h - r + r * Math.sin(t)]);
    }
    pts.push([0, h]);
    return pts;
  }
  if (profile === 'classic') {
    // A tall flat board, a small step in, then a rounded bead up to the wall.
    const top = Math.min(h * 0.32, 40);
    const step = d * 0.3;
    const pts: [number, number][] = [[d, 0], [d, h - top], [d - step, h - top + step * 0.6]];
    const r = d - step;
    const base = h - top + step * 0.6;
    const rise = h - base;
    for (let i = 1; i <= 6; i++) {
      const t = (i / 6) * (Math.PI / 2);
      pts.push([r * Math.cos(t), base + rise * Math.sin(t)]);
    }
    return pts;
  }
  return [[d, 0], [d, h], [0, h]];
}

