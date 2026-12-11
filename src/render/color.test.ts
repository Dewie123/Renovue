import { describe, expect, it } from 'vitest';
import { albedoLinear, cctChroma, cctToLinearRgb, deltaE2000, lightRgb, luminance, srgbToLab, wbGains, WB_NEUTRAL } from './color';

describe('colour science', () => {
  it('blackbody colours have unit luminance at any CCT (photometric quantities stay exact)', () => {
    for (const k of [2200, 2700, 3000, 4000, 5000, 6500]) expect(luminance(cctToLinearRgb(k))).toBeCloseTo(1, 6);
  });

  it('warm light is red-heavy, cool light is blue-heavy', () => {
    const w = cctChroma(2700);
    const c = cctChroma(6500);
    expect(w[0]).toBeGreaterThan(w[2]);
    expect(c[2]).toBeGreaterThan(w[2]);
  });

  it('white balance neutralises its own white point and is identity at D65', () => {
    const g = wbGains(WB_NEUTRAL);
    for (const x of g) expect(x).toBeCloseTo(1, 2);
    // Balanced to its own CCT, a 3000 K lamp renders like the reference white (a 6504 K blackbody).
    const n = lightRgb(3000, 3000);
    const ref = cctToLinearRgb(WB_NEUTRAL);
    for (let i = 0; i < 3; i++) expect(n[i]).toBeCloseTo(ref[i], 6);
    expect(luminance(n)).toBeCloseTo(1, 6);
  });

  it('caps paint albedo at a physically plausible maximum', () => {
    const a = albedoLinear('#ffffff');
    expect(Math.max(...a)).toBeLessThanOrEqual(0.881);
  });

  it('deltaE2000 is zero for identical colours and grows with difference', () => {
    expect(deltaE2000(srgbToLab('#808080'), srgbToLab('#808080'))).toBeCloseTo(0, 6);
    expect(deltaE2000(srgbToLab('#808080'), srgbToLab('#8a8080'))).toBeGreaterThan(1);
  });
});
