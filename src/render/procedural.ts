// Procedural surface detail for library materials (no downloads, all generated locally):
// wood grain, marble veining, terrazzo chips, stone/microcement mottling, fabric weave and
// grasscloth, plus normal and roughness maps derived from the tile/grout layout so grout lines
// are recessed and matte while tile faces stay glossy.
import type { Material } from '../model/types';

export type SurfaceKind =
  | 'wood' | 'marble' | 'terrazzo' | 'mottle' | 'stone' | 'weave' | 'grasscloth'
  | 'boucle' | 'velvet' | 'leather' | 'jute' | 'cane' | 'persian' | 'berber' | 'ribbed' | 'tatami' | 'pile'
  | 'washi' | 'plaster' | 'travertine' | 'onyx' | 'none';

/** Choose the surface detail for a material from its category and name. */
export function surfaceKind(m: Material): SurfaceKind {
  const n = m.name.toLowerCase();
  if (m.map) return 'none'; // photos carry their own detail
  if (/terrazzo/.test(n)) return 'terrazzo';
  if (/boucl/.test(n)) return 'boucle';
  if (/velvet/.test(n)) return 'velvet';
  if (/leather/.test(n)) return 'leather';
  if (/persian/.test(n)) return 'persian';
  if (/berber/.test(n)) return 'berber';
  if (/ribbed/.test(n)) return 'ribbed';
  if (/tatami/.test(n)) return 'tatami';
  if (/jute|sisal/.test(n)) return 'jute';
  if (/^rug\b/.test(n)) return 'pile';
  if (/cane|rattan/.test(n)) return 'cane';
  if (/washi/.test(n)) return 'washi';
  if (/limewash|plaster/.test(n)) return 'plaster';
  if (/onyx/.test(n)) return 'onyx';
  if (/travertine/.test(n) && m.pattern === 'none') return 'travertine';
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
          if (br + bg + bb < 300) {
            // A dark marble (Nero Marquina, Emperador, Verde): the veins are pale, not dark.
            const cloud = fbm(u, v, 5, 4, seed + 21);
            k = 0.86 + cloud * 0.3;
            const second = Math.pow(1 - Math.abs(Math.sin((u * 3 - v * 2) * Math.PI * 2 + fbm(u, v, 4, 4, seed + 60) * 11)), 26);
            const lift = Math.min(1, fine * 0.9 + soft * 0.06 + second * 0.55);
            dr = lift * (232 - br);
            dg = lift * (226 - bg);
            db = lift * (214 - bb);
          }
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
        case 'boucle': {
          // Looped yarn: small bright nubs with shadow between them.
          const nub = fbm(u, v, Math.max(8, Math.round(mmW / 3.2)), 2, seed);
          const big = fbm(u, v, Math.max(3, Math.round(mmW / 14)), 2, seed + 8);
          k = 0.74 + Math.pow(nub, 1.4) * 0.42 + (big - 0.5) * 0.1;
          break;
        }
        case 'velvet': {
          // A short pile brushed in different directions: soft cloudy shading, nothing sharp.
          const brush = fbmA(u, v, 2, 3, 3, seed);
          const fine = fbm(u, v, Math.max(8, Math.round(mmW / 2)), 1, seed + 4);
          k = 0.86 + brush * 0.24 + (fine - 0.5) * 0.05;
          break;
        }
        case 'leather': {
          // Pebbled grain: cells with dark creases between them.
          const cells = Math.max(8, Math.round(mmW / 2.2));
          const cx = u * cells, cy = v * cells;
          const ix = Math.floor(cx), iy = Math.floor(cy);
          let d1 = 9, d2 = 9;
          for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
            const jx = ix + ox, jy = iy + oy;
            const wx = ((jx % cells) + cells) % cells, wy = ((jy % cells) + cells) % cells;
            const fx = jx + hash2(wx, wy, seed) - cx, fy = jy + hash2(wx, wy, seed + 1) - cy;
            const d = Math.sqrt(fx * fx + fy * fy);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
          }
          const crease = Math.min(1, (d2 - d1) * 3.5);
          k = 0.82 + crease * 0.18 + (fbm(u, v, 3, 3, seed + 12) - 0.5) * 0.14;
          break;
        }
        case 'jute': case 'tatami': {
          // Thick strands laid one way with a binding thread across (jute is a coarse basket weave).
          const pitch = kind === 'tatami' ? 2.2 : 5;
          const tx = (x / pxPerMm) / pitch, ty = (y / pxPerMm) / pitch;
          if (kind === 'tatami') {
            const strand = Math.sin((ty - Math.floor(ty)) * Math.PI);
            const bind = Math.abs(((tx / 6) % 1) - 0.5) < 0.04 ? -0.07 : 0;
            k = 0.82 + strand * 0.2 + bind + (fbmA(u, v, 2, Math.max(8, Math.round(mmH / 3)), 2, seed) - 0.5) * 0.16;
            dg = (hash2(Math.floor(ty), 3, seed) - 0.5) * 10;
          } else {
            const over = (Math.floor(tx) + Math.floor(ty)) % 2 === 0;
            const across = over ? ty - Math.floor(ty) : tx - Math.floor(tx);
            const twist = Math.sin(((over ? tx : ty) * 3.1 + across * 2) * Math.PI);
            k = 0.72 + 0.26 * Math.sin(across * Math.PI) + twist * 0.05 + (hash2(Math.floor(tx), Math.floor(ty), seed) - 0.5) * 0.14;
          }
          break;
        }
        case 'cane': {
          // Open cane webbing: strands at 0°, 90° and both diagonals leave little octagonal holes.
          const p = 11;
          const sx = ((x / pxPerMm) % p) / p, sy = ((y / pxPerMm) % p) / p;
          const band = (t: number, w: number) => Math.abs(t - 0.5) < w;
          const d1 = (sx + sy) % 1, d2 = (sx - sy + 1) % 1;
          const on = band(sx, 0.13) || band(sy, 0.13) || band(d1, 0.09) || band(d2, 0.09);
          k = on ? 0.92 + (fbm(u, v, 30, 2, seed) - 0.5) * 0.2 : 0.42;
          break;
        }
        case 'persian': {
          // A traditional carpet: border bands, a field of repeating medallions, and an abrash (the
          // uneven fading of hand-dyed wool). Colours come from the base (field) colour.
          const fu = Math.abs(u - 0.5) * 2, fv = Math.abs(v - 0.5) * 2;
          const edge = Math.max(fu, fv);
          const ivory = [226, 212, 184], navy = [34, 44, 70], gold = [186, 142, 72], rose = [150, 70, 58];
          let col: number[] = [br, bg, bb];
          const mix = (c: number[]) => { col = c; };
          if (edge > 0.955) mix(navy);
          else if (edge > 0.93) mix(ivory);
          else if (edge > 0.8) {
            // Main border: little rosettes on a dark ground.
            const along = fu > fv ? v : u;
            const t = (along * 22) % 1, s = (edge - 0.8) / 0.13;
            const r2 = (t - 0.5) * (t - 0.5) + (s - 0.5) * (s - 0.5) * 0.6;
            mix(r2 < 0.035 ? gold : r2 < 0.09 ? ivory : navy);
          } else if (edge > 0.775) mix(gold);
          else {
            // Field: diamonds within diamonds, with small flowers between.
            const gx = u * 6, gy = v * 6;
            const lx = Math.abs((gx % 1) - 0.5), ly = Math.abs((gy % 1) - 0.5);
            const dia = lx + ly;
            const centre = Math.abs(u - 0.5) / 0.3 + Math.abs(v - 0.5) / 0.38;
            if (centre < 0.56) {
              // The medallion: rings of colour round a small flower, with a toothed edge.
              const tooth = Math.sin(Math.atan2(v - 0.5, u - 0.5) * 16) * 0.018;
              const c = centre + tooth;
              mix(c < 0.07 ? gold : c < 0.13 ? ivory : c < 0.26 ? rose : c < 0.3 ? gold : c < 0.44 ? (dia < 0.16 ? ivory : navy) : c < 0.49 ? gold : ivory);
            }
            else if (dia < 0.1) mix(ivory);
            else if (dia < 0.2) mix(navy);
            else if (dia < 0.26) mix(gold);
            else if (dia > 0.47) mix(rose);
          }
          const abrash = 0.9 + fbmA(u, v, 1, 9, 2, seed) * 0.2;
          const knot = 0.94 + hash2(x, y, seed) * 0.1;
          k = abrash * knot;
          dr = col[0] - br; dg = col[1] - bg; db = col[2] - bb;
          dr *= k; dg *= k; db *= k;
          break;
        }
        case 'berber': {
          // Shaggy ivory wool with thin, slightly wobbly dark diamonds.
          const wob = (fbm(u, v, 5, 2, seed) - 0.5) * 0.06;
          const gx = u * 3 + wob, gy = v * 4 + wob;
          const dia = Math.abs((gx % 1) - 0.5) + Math.abs((gy % 1) - 0.5);
          const line = Math.abs(dia - 0.5) < 0.022;
          const pile = fbm(u, v, Math.max(8, Math.round(mmW / 5)), 2, seed + 2);
          k = 0.82 + pile * 0.26;
          if (line) { dr = 62 - br; dg = 56 - bg; db = 52 - bb; }
          break;
        }
        case 'ribbed': {
          const ribs = (y / pxPerMm) / 9;
          k = 0.78 + 0.24 * Math.pow(Math.sin((ribs - Math.floor(ribs)) * Math.PI), 0.7) + (fbm(u, v, Math.max(8, Math.round(mmW / 4)), 2, seed) - 0.5) * 0.12;
          break;
        }
        case 'pile': {
          // A cut-pile rug: fine fibre noise and the soft tracks left where it was brushed.
          const fibre = fbm(u, v, Math.max(8, Math.round(mmW / 2.5)), 2, seed);
          const track = fbmA(u, v, 2, 3, 2, seed + 6);
          k = 0.84 + fibre * 0.16 + (track - 0.5) * 0.16;
          break;
        }
        case 'washi': {
          // Handmade paper: long fibres scattered through a cloudy sheet.
          const cloud = fbm(u, v, 4, 3, seed);
          const f1 = fbmA(u, v, 3, 40, 2, seed + 3), f2 = fbmA(u, v, 40, 3, 2, seed + 9);
          const fibres = Math.max(Math.pow(f1, 6), Math.pow(f2, 6));
          k = 0.93 + (cloud - 0.5) * 0.1 + fibres * 0.5;
          break;
        }
        case 'plaster': {
          // Limewash and trowelled plaster: broad, soft, crossing brush clouds.
          const a = fbmA(u, v, 2, 3, 4, seed), b2 = fbmA(u, v, 3, 2, 4, seed + 40);
          const stroke = fbmA(u + a * 0.15, v, 5, 14, 2, seed + 80);
          k = 0.9 + (a - 0.5) * 0.16 + (b2 - 0.5) * 0.1 + (stroke - 0.5) * 0.07;
          break;
        }
        case 'travertine': {
          // Bedding bands running one way, with the open pores travertine is known for.
          const bandW = fbmA(u, v, 1, 2, 2, seed + 5) * 0.08;
          const bands = fbmA(u, v + bandW, 1, Math.max(6, Math.round(mmH / 28)), 3, seed);
          const fine = fbmA(u, v, 2, Math.max(12, Math.round(mmH / 6)), 2, seed + 14);
          const pore = fbmA(u, v, Math.max(4, Math.round(mmW / 24)), Math.max(8, Math.round(mmH / 7)), 2, seed + 30);
          k = 0.9 + (bands - 0.5) * 0.26 + (fine - 0.5) * 0.08 - (pore > 0.7 ? (pore - 0.7) * 1.3 : 0);
          dr = (bands - 0.5) * 8;
          break;
        }
        case 'onyx': {
          // Translucent bands, folded, with pale and deep honey layers.
          const t = fbm(u, v, 2, 4, seed);
          const band = Math.sin((v * 5 + u * 1.5 + t * 5) * Math.PI * 2);
          const fine = Math.sin((v * 22 + t * 20) * Math.PI * 2);
          k = 0.86 + band * 0.16 + fine * 0.05;
          dr = band * 14; dg = band * 6; db = -band * 10;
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
    case 'boucle': case 'leather': return 120;
    case 'velvet': case 'pile': return 500;
    case 'jute': case 'tatami': case 'ribbed': return 180;
    case 'cane': return 88;
    case 'persian': return 2400;
    case 'berber': return 1200;
    case 'washi': return 600;
    case 'plaster': return 2400;
    case 'travertine': return 1200;
    case 'onyx': return 1400;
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
