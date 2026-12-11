// Colour science helpers: sRGB <-> linear, LRV-driven albedo, Planckian colour temperature.

export function hexToSrgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function srgbToHex([r, g, b]: [number, number, number]): string {
  const c = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export const luminance = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Physically plausible albedo cap: real paints top out around 0.9 reflectance. */
export const ALBEDO_CAP = 0.88;

/**
 * Linear albedo for a material colour. If an LRV is given (CIE Y × 100), the colour's chromaticity
 * is kept and its luminance set to LRV/100, which is what drives how much light the surface bounces.
 */
export function albedoLinear(hex: string, lrv?: number): [number, number, number] {
  const lin = hexToSrgb(hex).map(toLinear) as [number, number, number];
  let out = lin;
  if (lrv !== undefined) {
    const y = luminance(lin);
    const target = Math.min(lrv / 100, ALBEDO_CAP);
    const s = y > 1e-6 ? target / y : 0;
    out = lin.map((c) => c * s) as [number, number, number];
  }
  const maxC = Math.max(...out);
  if (maxC > ALBEDO_CAP) out = out.map((c) => (c * ALBEDO_CAP) / maxC) as [number, number, number];
  return out;
}

/** Approximate LRV of an sRGB colour. */
export function lrvOf(hex: string): number {
  return luminance(hexToSrgb(hex).map(toLinear) as [number, number, number]) * 100;
}

/**
 * Linear RGB of a blackbody at the given CCT, normalised so the max channel is 1.
 * Uses the CIE 1931 Planckian locus (Kim et al. cubic spline) -> XYZ -> linear sRGB.
 */
/** Chromaticity of a blackbody, linear sRGB, normalised so its brightest channel is 1 (for swatches). */
export function cctChroma(kelvin: number): [number, number, number] {
  const [r, g, b] = cctToLinearRgb(kelvin);
  const m = Math.max(r, g, b);
  return [r / m, g / m, b / m];
}

/**
 * Linear sRGB of a blackbody at unit luminance (Y = 1), so that multiplying by a photometric
 * intensity (cd, lx) keeps the luminous quantity exact whatever the colour temperature.
 */
export function cctToLinearRgb(kelvin: number): [number, number, number] {
  const T = Math.max(1667, Math.min(25000, kelvin));
  let x: number;
  if (T <= 4000) x = -0.2661239e9 / T ** 3 - 0.234358e6 / T ** 2 + 0.8776956e3 / T + 0.17991;
  else x = -3.0258469e9 / T ** 3 + 2.1070379e6 / T ** 2 + 0.2226347e3 / T + 0.24039;
  let y: number;
  if (T <= 2222) y = -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683;
  else if (T <= 4000) y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867;
  else y = 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const Y = 1;
  const X = (x / y) * Y;
  const Z = ((1 - x - y) / y) * Y;
  let r = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  let g = -0.969266 * X + 1.8760108 * Y + 0.041556 * Z;
  let b = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;
  r = Math.max(0, r);
  g = Math.max(0, g);
  b = Math.max(0, b);
  const lum = luminance([r, g, b]);
  return [r / lum, g / lum, b / lum];
}

/** D65 white of sRGB. */
export const WB_NEUTRAL = 6504;

/**
 * Von Kries white-balance gains (in linear sRGB) that render a blackbody of `whiteK` as neutral,
 * as a camera or an adapted eye would. Luminance of white is preserved.
 */
export function wbGains(whiteK: number): [number, number, number] {
  const w = cctToLinearRgb(whiteK);
  const d = cctToLinearRgb(WB_NEUTRAL);
  const g: [number, number, number] = [d[0] / w[0], d[1] / w[1], d[2] / w[2]];
  const y = luminance(g);
  return [g[0] / y, g[1] / y, g[2] / y];
}

/** Light colour at unit luminance, as seen through the given white balance. */
export function lightRgb(kelvin: number, whiteK = WB_NEUTRAL): [number, number, number] {
  const c = cctToLinearRgb(kelvin);
  const g = wbGains(whiteK);
  const out: [number, number, number] = [c[0] * g[0], c[1] * g[1], c[2] * g[2]];
  const y = luminance(out);
  return [out[0] / y, out[1] / y, out[2] / y];
}

/** Apply white-balance gains to an sRGB hex colour (e.g. the sky seen through the windows). */
export function balanceHex(hex: string, whiteK: number): string {
  const g = wbGains(whiteK);
  const lin = hexToSrgb(hex).map(toLinear);
  return srgbToHex([toSrgb(lin[0] * g[0]), toSrgb(lin[1] * g[1]), toSrgb(lin[2] * g[2])]);
}

/** sRGB hex swatch for a colour temperature (for UI). */
export function cctToHex(kelvin: number): string {
  return srgbToHex(cctChroma(kelvin).map(toSrgb) as [number, number, number]);
}

/** CIE76/2000-ready Lab conversion (D65). */
export function srgbToLab(hex: string): [number, number, number] {
  const [r, g, b] = hexToSrgb(hex).map(toLinear);
  const X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const Z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(X);
  const fy = f(Y);
  const fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIEDE2000 colour difference. */
export function deltaE2000(lab1: [number, number, number], lab2: [number, number, number]): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h = (b: number, a: number) => {
    if (a === 0 && b === 0) return 0;
    const v = Math.atan2(b, a) / rad;
    return v >= 0 ? v : v + 360;
  };
  const h1p = h(b1, a1p);
  const h2p = h(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lpm = (L1 + L2) / 2;
  const Cpm = (C1p + C2p) / 2;
  let hpm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hpm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
    else hpm = (h1p + h2p) / 2;
  }
  const T = 1 - 0.17 * Math.cos((hpm - 30) * rad) + 0.24 * Math.cos(2 * hpm * rad) + 0.32 * Math.cos((3 * hpm + 6) * rad) - 0.2 * Math.cos((4 * hpm - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hpm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lpm - 50) ** 2) / Math.sqrt(20 + (Lpm - 50) ** 2);
  const Sc = 1 + 0.045 * Cpm;
  const Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}
