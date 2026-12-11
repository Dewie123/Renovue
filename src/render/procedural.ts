// Procedural surface detail for library materials (no downloads, all generated locally):
// wood grain, marble veining, terrazzo chips, stone/microcement mottling, fabric weave and
// grasscloth, plus normal and roughness maps derived from the tile/grout layout so grout lines
// are recessed and matte while tile faces stay glossy.
import type { Material } from '../model/types';

export type SurfaceKind = 'wood' | 'marble' | 'terrazzo' | 'mottle' | 'stone' | 'weave' | 'grasscloth' | 'none';

/** Choose the surface detail for a material from its category and name. */
export function surfaceKind(m: Material): SurfaceKind {
  const n = m.name.toLowerCase();
  if (m.map) return 'none'; // photos carry their own detail
  if (/terrazzo/.test(n)) return 'terrazzo';
  if (/marble|calacatta|carrara|statuario/.test(n)) return 'marble';
  if (/grasscloth/.test(n)) return 'grasscloth';
  if (m.category === 'fabric') return /felt/.test(n) ? 'mottle' : 'weave';
  if (/oak|walnut|timber|wood|teak|ash|basswood|veneer/.test(n) && ['timber', 'vinyl', 'laminate', 'plastic'].includes(m.category)) return 'wood';
  if (m.category === 'timber') return 'wood';
  if (m.category === 'concrete' || /microcement|screed|cement/.test(n)) return 'mottle';
  if (m.category === 'stone' || /travertine|stone|slate|granite/.test(n)) return /quartz/.test(n) && !/calacatta/.test(n) ? 'mottle' : 'stone';
  if (m.category === 'tile' && /stone|concrete|cement/.test(n)) return 'stone';
  return 'none';
}

// ---- Deterministic, tileable value noise ----------------------------------------------------

function hash2(x: number, y: number, seed: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Value noise on a lattice that wraps every px x py cells (so textures tile seamlessly). */
function vnoise(x: number, y: number, px: number, py: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const wx = (i: number) => ((i % px) + px) % px;
  const wy = (i: number) => ((i % py) + py) % py;
  const a = hash2(wx(xi), wy(yi), seed);
  const b = hash2(wx(xi + 1), wy(yi), seed);
  const c = hash2(wx(xi), wy(yi + 1), seed);
  const d = hash2(wx(xi + 1), wy(yi + 1), seed);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * Fractal noise in 0..1, tileable over the unit square, with integer base frequencies fx, fy
 * (anisotropic: e.g. long wood fibres use fx << fy).
 */
function fbmA(u: number, v: number, fx: number, fy: number, octaves: number, seed: number) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let ax = Math.max(1, Math.round(fx));
  let ay = Math.max(1, Math.round(fy));
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u * ax, v * ay, ax, ay, seed + o * 101);
    norm += amp;
    amp *= 0.5;
    ax *= 2;
    ay *= 2;
  }
  return sum / norm;
}

const fbm = (u: number, v: number, f: number, octaves: number, seed: number) => fbmA(u, v, f, f, octaves, seed);

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const clamp = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);

/**
 * Paint a w x h pixel texture (one tile / plank, or one seamless swatch) at `pxPerMm`.
 * For wood, the grain runs along x. Returns a canvas.
 */
export function proceduralTile(kind: SurfaceKind, m: Material, w: number, h: number, pxPerMm: number, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  const g = c.getContext('2d')!;
  const img = g.createImageData(c.width, c.height);
  const px = img.data;
  const [br, bg, bb] = rgb(m.color);
  const W = c.width;
  const H = c.height;
  // Swatch-level tone variation (per tile / plank).
  // Wood gets half the swing: boards from one batch differ a little, and a floor of alternating
  // light and dark planks reads as stripes, not timber.
  const tone = 1 + (hash2(seed, 7, 3) - 0.5) * 2 * Math.min(0.12, m.variation + 0.02) * (kind === 'wood' ? 0.45 : 1);
  const mmW = W / pxPerMm;
  const mmH = H / pxPerMm;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      let k = 1;
      let dr = 0;
      let dg = 0;
      let db = 0;
      switch (kind) {
        case 'wood': {
          // Growth rings stretched along the plank, warped by low-frequency noise; pores as fine streaks.
          // Long fibres: soft bands a few millimetres across that wander along the board, fine
          // pores on top, and faint growth lines. Low contrast throughout; strong regular lines
          // look like corduroy from across a room.
          const rings = Math.max(1, Math.round(mmH * 0.045));
          const warp = fbmA(u, v, 2, 2, 3, seed) * 2.4 + fbmA(u, v, 1, 1, 2, seed + 9) * 1.6;
          const ring = Math.sin((v * rings + warp) * Math.PI);
          const late = Math.pow(Math.abs(ring), 3);
          const bands = fbmA(u, v, Math.max(1, Math.round(mmW / 500)), Math.max(3, Math.round(mmH / 7)), 4, seed + 33);
          const pores = fbmA(u, v, Math.max(1, Math.round(mmW / 90)), Math.max(4, Math.round(mmH / 1.2)), 2, seed + 71);
          k = 0.98 + (bands - 0.5) * 0.2 + (pores - 0.5) * 0.08 - 0.045 * late;
          dr = 3 * (1 - late);
          break;
        }
        case 'marble': {
          const t = fbm(u, v, 3, 5, seed);
          const vein = Math.abs(Math.sin((u * 2 + v * 1) * Math.PI * 2 + t * 9));
          const fine = Math.pow(1 - vein, 18);
          const soft = Math.pow(1 - vein, 4);
          k = 1 - fine * 0.42 - soft * 0.07 + (fbm(u, v, 8, 3, seed + 5) - 0.5) * 0.04;
          dr = -fine * 10;
          dg = -fine * 8;
          db = -fine * 2;
          break;
        }
        case 'terrazzo': {
          // Aggregate chips on a cement matrix.
          const cells = Math.max(4, Math.round(mmW / 9));
          const cx = u * cells;
          const cy = v * cells * (mmH / mmW);
          const ix = Math.floor(cx);
          const iy = Math.floor(cy);
          let best = 9;
          let id = 0;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const jx = ix + ox;
              const jy = iy + oy;
              const wx = ((jx % cells) + cells) % cells;
              const wy = ((jy % 10000) + 10000) % 10000;
              const fx = jx + hash2(wx, wy, seed) - cx;
              const fy = jy + hash2(wx, wy, seed + 1) - cy;
              const d = fx * fx + fy * fy;
              if (d < best) { best = d; id = hash2(wx, wy, seed + 2); }
            }
          }
          const size = 0.08 + 0.18 * hash2(Math.floor(id * 1000), 1, seed);
          if (best < size) {
            const pal = id < 0.35 ? [0.55, 0.53, 0.5] : id < 0.6 ? [1.12, 1.1, 1.06] : id < 0.8 ? [0.78, 0.72, 0.66] : [0.42, 0.42, 0.44];
            k = 1;
            dr = (pal[0] - 1) * br;
            dg = (pal[1] - 1) * bg;
            db = (pal[2] - 1) * bb;
          } else {
            k = 0.97 + (fbm(u, v, 16, 2, seed) - 0.5) * 0.06;
          }
          break;
        }
        case 'stone': {
          const n1 = fbm(u, v, 4, 5, seed);
          const pits = hash2(x, y, seed) > 0.985 ? -0.12 : 0;
          k = 0.9 + n1 * 0.2 + pits + (fbm(u, v, 24, 2, seed + 3) - 0.5) * 0.05;
          break;
        }
        case 'mottle': {
          const n1 = fbm(u, v, 3, 5, seed);
          const n2 = fbm(u, v, 12, 3, seed + 17);
          k = 0.93 + n1 * 0.12 + (n2 - 0.5) * 0.05;
          break;
        }
        case 'weave': {
          // Plain weave: alternating warp/weft threads, ~0.8 mm pitch.
          const tx = (x / pxPerMm) / 0.8;
          const ty = (y / pxPerMm) / 0.8;
          const over = (Math.floor(tx) + Math.floor(ty)) % 2 === 0;
          const along = over ? tx - Math.floor(tx) : ty - Math.floor(ty);
          const across = over ? ty - Math.floor(ty) : tx - Math.floor(tx);
          k = 0.9 + 0.12 * Math.sin(across * Math.PI) - 0.04 * Math.abs(along - 0.5) + (fbm(u, v, 6, 2, seed) - 0.5) * 0.06;
          break;
        }
        case 'grasscloth': {
          const fibre = fbmA(u, v, Math.max(1, Math.round(mmW / 60)), Math.max(8, Math.round(mmH / 1.5)), 3, seed);
          k = 0.85 + fibre * 0.3 + (fbm(u, v, 4, 2, seed + 4) - 0.5) * 0.08;
          break;
        }
        default:
          break;
      }
      const i = (y * W + x) * 4;
      px[i] = clamp(br * k * tone + dr);
      px[i + 1] = clamp(bg * k * tone + dg);
      px[i + 2] = clamp(bb * k * tone + db);
      px[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Physical size (mm) of a seamless swatch for unpatterned materials. */
export function swatchSizeMm(kind: SurfaceKind): number {
  switch (kind) {
    case 'weave': return 40;
    case 'grasscloth': return 400;
    case 'marble': return 1600;
    case 'wood': return 1200;
    case 'terrazzo': return 600;
    default: return 1000;
  }
}

/**
 * Normal + roughness maps from a height canvas (white = tile face, black = grout) and the colour
 * canvas (fine relief from luminance). Returns canvases ready for CanvasTexture.
 */
export function reliefMaps(height: HTMLCanvasElement, color: HTMLCanvasElement, opts: { strength: number; faceRoughness: number; groutRoughness: number; detail: number }) {
  const W = height.width;
  const H = height.height;
  const hd = height.getContext('2d')!.getImageData(0, 0, W, H).data;
  const cd = color.getContext('2d')!.getImageData(0, 0, W, H).data;
  const hgt = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const lum = (cd[i * 4] * 0.2126 + cd[i * 4 + 1] * 0.7152 + cd[i * 4 + 2] * 0.0722) / 255;
    hgt[i] = hd[i * 4] / 255 + (lum - 0.5) * opts.detail;
  }
  const normal = document.createElement('canvas');
  normal.width = W;
  normal.height = H;
  const rough = document.createElement('canvas');
  rough.width = W;
  rough.height = H;
  const nImg = normal.getContext('2d')!.createImageData(W, H);
  const rImg = rough.getContext('2d')!.createImageData(W, H);
  const at = (x: number, y: number) => hgt[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * opts.strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * opts.strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * W + x) * 4;
      nImg.data[i] = clamp((-dx / len) * 127.5 + 127.5);
      nImg.data[i + 1] = clamp((dy / len) * 127.5 + 127.5);
      nImg.data[i + 2] = clamp((1 / len) * 127.5 + 127.5);
      nImg.data[i + 3] = 255;
      const face = hd[i] / 255;
      const r = opts.groutRoughness + (opts.faceRoughness - opts.groutRoughness) * face;
      rImg.data[i] = 0;
      rImg.data[i + 1] = clamp(r * 255);
      rImg.data[i + 2] = 0;
      rImg.data[i + 3] = 255;
    }
  }
  normal.getContext('2d')!.putImageData(nImg, 0, 0);
  rough.getContext('2d')!.putImageData(rImg, 0, 0);
  return { normal, rough };
}
