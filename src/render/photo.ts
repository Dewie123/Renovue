// Photo processing for the Material Studio: perspective rectification, white balance, flattening.
import { toLinear, toSrgb } from './color';

export type Pt = { x: number; y: number };

/** Homography mapping the unit square corners (0,0),(1,0),(1,1),(0,1) to quad q[0..3]. */
function squareToQuad(q: Pt[]): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  let g = 0;
  let h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const c = p0.x;
  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  const f = p0.y;
  return [a, b, c, d, e, f, g, h, 1];
}

/**
 * Warp the quad (TL, TR, BR, BL) of `src` into a w×h rectangle with bilinear sampling.
 * This removes keystone/perspective so the tile is square-on at a known size.
 */
export function rectify(src: HTMLImageElement | HTMLCanvasElement, quad: Pt[], w: number, h: number): HTMLCanvasElement {
  const sw = 'naturalWidth' in src ? src.naturalWidth : src.width;
  const sh = 'naturalHeight' in src ? src.naturalHeight : src.height;
  const sc = document.createElement('canvas');
  sc.width = sw;
  sc.height = sh;
  const sctx = sc.getContext('2d', { willReadFrequently: true })!;
  sctx.drawImage(src, 0, 0);
  const sdata = sctx.getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const H = squareToQuad(quad);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const den = H[6] * u + H[7] * v + 1;
      const px = (H[0] * u + H[1] * v + H[2]) / den - 0.5;
      const py = (H[3] * u + H[4] * v + H[5]) / den - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(px)));
      const y0 = Math.max(0, Math.min(sh - 1, Math.floor(py)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = Math.max(0, Math.min(1, px - x0));
      const fy = Math.max(0, Math.min(1, py - y0));
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = sdata[(y0 * sw + x0) * 4 + c];
        const b = sdata[(y0 * sw + x1) * 4 + c];
        const cc = sdata[(y1 * sw + x0) * 4 + c];
        const d = sdata[(y1 * sw + x1) * 4 + c];
        img.data[o + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy;
      }
      img.data[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

export interface Correction {
  /** Linear-space RGB multipliers (white balance). */
  wb: [number, number, number];
  /** Exposure multiplier in linear space. */
  exposure: number;
  /** Remove low-frequency lighting gradients (0..1). */
  flatten: number;
}

/** Gains that make the given sRGB sample neutral grey without changing its luminance. */
export function whiteBalanceFrom(sample: [number, number, number]): [number, number, number] {
  const lin = sample.map((c) => toLinear(c / 255)) as [number, number, number];
  const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return lin.map((c) => (c > 1e-4 ? y / c : 1)) as [number, number, number];
}

/** Apply white balance, exposure and gradient flattening in linear light. */
export function correct(src: HTMLCanvasElement, c: Correction): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const ctx = src.getContext('2d', { willReadFrequently: true })!;
  const data = ctx.getImageData(0, 0, w, h);
  const d = data.data;
  // Luminance field, heavily blurred, for flattening uneven lighting across the sample.
  let blur: Float32Array | null = null;
  let mean = 0;
  if (c.flatten > 0) {
    const small = 16;
    const sc = document.createElement('canvas');
    sc.width = small;
    sc.height = small;
    const sctx = sc.getContext('2d', { willReadFrequently: true })!;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(src, 0, 0, small, small);
    const sd = sctx.getImageData(0, 0, small, small).data;
    const lum = new Float32Array(small * small);
    for (let i = 0; i < small * small; i++) {
      lum[i] = 0.2126 * toLinear(sd[i * 4] / 255) + 0.7152 * toLinear(sd[i * 4 + 1] / 255) + 0.0722 * toLinear(sd[i * 4 + 2] / 255);
      mean += lum[i];
    }
    mean /= small * small;
    blur = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const fx = Math.min(small - 1.001, Math.max(0, (x / w) * small - 0.5));
        const fy = Math.min(small - 1.001, Math.max(0, (y / h) * small - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const a = lum[y0 * small + x0];
        const b = lum[y0 * small + x0 + 1];
        const cc = lum[(y0 + 1) * small + x0];
        const dd = lum[(y0 + 1) * small + x0 + 1];
        blur[y * w + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (cc * (1 - tx) + dd * tx) * ty;
      }
    }
  }
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let k = c.exposure;
    if (blur) k *= Math.pow(mean / Math.max(1e-4, blur[p]), c.flatten);
    for (let ch = 0; ch < 3; ch++) {
      const lin = toLinear(d[i + ch] / 255) * c.wb[ch] * k;
      d[i + ch] = Math.round(toSrgb(Math.min(1, lin)) * 255);
    }
  }
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  out.getContext('2d')!.putImageData(data, 0, 0);
  return out;
}

/** Average sRGB colour of a canvas (for the material's base colour / LRV readout). */
export function averageColor(c: HTMLCanvasElement): [number, number, number] {
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    r += toLinear(d[i] / 255);
    g += toLinear(d[i + 1] / 255);
    b += toLinear(d[i + 2] / 255);
  }
  return [toSrgb(r / n), toSrgb(g / n), toSrgb(b / n)];
}

/** Downscale a canvas so its longest side is at most `max` px, returning a JPEG data URL. */
export function toDataUrl(c: HTMLCanvasElement, max = 1024): string {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c.toDataURL('image/jpeg', 0.9);
  const o = document.createElement('canvas');
  o.width = Math.round(c.width * s);
  o.height = Math.round(c.height * s);
  const ctx = o.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL('image/jpeg', 0.9);
}

/** Roughness / clear-coat presets by finish (gloss cannot be measured from one photo). */
export const FINISH_PRESETS = [
  { id: 'polished', label: 'Polished / gloss', roughness: 0.06, clearcoat: 0.7 },
  { id: 'satin', label: 'Satin / honed', roughness: 0.3, clearcoat: 0.2 },
  { id: 'matt', label: 'Matt', roughness: 0.6, clearcoat: 0 },
  { id: 'textured', label: 'Textured / rough', roughness: 0.85, clearcoat: 0 },
] as const;
