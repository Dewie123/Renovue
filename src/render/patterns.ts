// Procedural tile / plank layouts rendered to a seamless canvas covering exactly one pattern period.
import type { Material } from '../model/types';
import { proceduralTile, type SurfaceKind } from './procedural';

export interface PatternResult {
  canvas: HTMLCanvasElement;
  /** Height mask: white tile faces, black grout (for normal / roughness maps). */
  mask: HTMLCanvasElement;
  /** Real-world size of the canvas period, mm. */
  periodW: number;
  periodH: number;
}

interface Rect { x: number; y: number; w: number; h: number; vertical: boolean; id: number }

function hash(n: number) {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967295;
}

/** Best rational approximation p/q of x with q <= maxQ. */
function rational(x: number, maxQ = 6): [number, number] {
  let best: [number, number] = [Math.round(x), 1];
  let bestErr = Math.abs(x - best[0]);
  for (let q = 1; q <= maxQ; q++) {
    const p = Math.round(x * q);
    const err = Math.abs(x - p / q);
    if (err < bestErr - 1e-9) {
      best = [p, q];
      bestErr = err;
    }
  }
  return best;
}

/** Lay out the tiles that make up exactly one period. Rects may straddle the edge (drawn wrapped). */
export function layout(m: Pick<Material, 'pattern' | 'sizeW' | 'sizeH' | 'groutWidth'>) {
  const g = m.groutWidth;
  const W = m.sizeW;
  const H = m.sizeH;
  const rects: Rect[] = [];
  let periodW = W + g;
  let periodH = H + g;
  switch (m.pattern) {
    case 'bond-half':
    case 'bond-third': {
      const rows = m.pattern === 'bond-half' ? 2 : 3;
      periodW = W + g;
      periodH = rows * (H + g);
      for (let r = 0; r < rows; r++) {
        rects.push({ x: (r * (W + g)) / rows, y: r * (H + g), w: W, h: H, vertical: false, id: r });
      }
      break;
    }
    case 'vertical-stack': {
      periodW = H + g;
      periodH = W + g;
      rects.push({ x: 0, y: 0, w: H, h: W, vertical: true, id: 0 });
      break;
    }
    case 'basketweave': {
      // Square cells of n planks; alternating direction.
      const n = Math.max(1, Math.round(W / (H + g)));
      const cell = n * (H + g);
      periodW = periodH = 2 * cell;
      let id = 0;
      for (let cy = 0; cy < 2; cy++) {
        for (let cx = 0; cx < 2; cx++) {
          const vertical = (cx + cy) % 2 === 1;
          for (let i = 0; i < n; i++) {
            if (vertical) rects.push({ x: cx * cell + i * (H + g), y: cy * cell, w: H, h: cell - g, vertical, id: id++ });
            else rects.push({ x: cx * cell, y: cy * cell + i * (H + g), w: cell - g, h: H, vertical, id: id++ });
          }
        }
      }
      break;
    }
    case 'herringbone':
    case 'chevron': {
      // Planks a x b (a long). Staircase lattice v1=(b,b), v2=(a,-a); rectangular period 2qa square
      // where a/b ~ p/q. Grout is taken out of each plank.
      const a = W + g;
      const b = H + g;
      const [, q] = rational(a / b);
      const P = 2 * q * a;
      periodW = periodH = P;
      const span = Math.ceil(P / b) + Math.ceil(a / b) + 4;
      let id = 0;
      for (let j = -Math.ceil(P / a) - 2; j <= Math.ceil(P / a) + 2; j++) {
        for (let k = -span; k <= span; k++) {
          const ox = k * b + j * a;
          const oy = k * b - j * a;
          // Horizontal plank then vertical plank of this step.
          const hx = ox;
          const hy = oy;
          const vx = ox + a;
          const vy = oy + b - a;
          if (hx < P && hx + a > 0 && hy < P && hy + b > 0) rects.push({ x: hx, y: hy, w: a - g, h: b - g, vertical: false, id: id++ });
          if (vx < P && vx + b > 0 && vy < P && vy + a > 0) rects.push({ x: vx, y: vy, w: b - g, h: a - g, vertical: true, id: id++ });
        }
      }
      break;
    }
    case 'stack':
    default:
      rects.push({ x: 0, y: 0, w: W, h: H, vertical: false, id: 0 });
  }
  return { rects, periodW, periodH };
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = imageCache.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
    imageCache.set(src, p);
  }
  return p;
}

/** Render one period of the pattern. `img` (optional) is a photo of ONE tile/plank. */
export function renderPattern(m: Material, img: HTMLImageElement | null, maxPx = 2048, proc: SurfaceKind = 'none'): PatternResult {
  const { rects, periodW, periodH } = layout(m);
  const pxPerMm = Math.min(proc !== 'none' && !img ? 1.25 : 2, maxPx / Math.max(periodW, periodH));
  const cw = Math.max(4, Math.round(periodW * pxPerMm));
  const ch = Math.max(4, Math.round(periodH * pxPerMm));
  const sx = cw / periodW;
  const sy = ch / periodH;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = m.groutColor;
  ctx.fillRect(0, 0, cw, ch);
  const mask = document.createElement('canvas');
  mask.width = cw;
  mask.height = ch;
  const mctx = mask.getContext('2d')!;
  mctx.fillStyle = '#000';
  mctx.fillRect(0, 0, cw, ch);
  mctx.fillStyle = '#fff';
  // Procedural detail: a few variants of one tile/plank, picked per tile by hash.
  const variants: HTMLCanvasElement[] = [];
  if (!img && proc !== 'none' && rects.length) {
    const r0 = rects[0];
    const ownW = (r0.vertical ? r0.h : r0.w) * pxPerMm;
    const ownH = (r0.vertical ? r0.w : r0.h) * pxPerMm;
    const n = Math.min(4, rects.length);
    for (let i = 0; i < n; i++) variants.push(proceduralTile(proc, m, ownW, ownH, pxPerMm, 1000 + i * 7));
  }
  const flat = !img && variants.length === 0;
  for (const r of rects) {
    const v = (hash(r.id * 7919 + 17) - 0.5) * 2 * m.variation;
    for (const dx of [-periodW, 0, periodW]) {
      for (const dy of [-periodH, 0, periodH]) {
        const x = (r.x + dx) * sx;
        const y = (r.y + dy) * sy;
        const w = r.w * sx;
        const h = r.h * sy;
        if (x > cw || y > ch || x + w < 0 || y + h < 0) continue;
        mctx.fillRect(x, y, w, h);
        if (flat) {
          ctx.fillStyle = m.color;
          ctx.fillRect(x, y, w, h);
        } else if (variants.length) {
          const vimg = variants[Math.floor(hash(r.id * 131 + 3) * variants.length)];
          ctx.save();
          if (r.vertical) {
            ctx.translate(x + w, y);
            ctx.rotate(Math.PI / 2);
            ctx.drawImage(vimg, 0, 0, h, w);
          } else {
            ctx.drawImage(vimg, x, y, w, h);
          }
          ctx.restore();
        } else {
          ctx.save();
          if (r.vertical) {
            ctx.translate(x + w, y);
            ctx.rotate(Math.PI / 2);
            drawCrop(ctx, img!, r.id, 0, 0, h, w);
          } else {
            drawCrop(ctx, img!, r.id, x, y, w, h);
          }
          ctx.restore();
        }
        if (v !== 0) {
          ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
          ctx.fillRect(x, y, w, h);
        }
      }
    }
  }
  return { canvas, mask, periodW, periodH };
}

/** Draw the tile photo into a rect. When the photo is a long strip (planks) use a random crop. */
function drawCrop(ctx: CanvasRenderingContext2D, img: HTMLImageElement, id: number, x: number, y: number, w: number, h: number) {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const targetAspect = w / h;
  const imgAspect = iw / ih;
  let cw = iw;
  let ch = ih;
  if (imgAspect > targetAspect * 1.15) cw = ih * targetAspect;
  else if (imgAspect < targetAspect / 1.15) ch = iw / targetAspect;
  const ox = (iw - cw) * hash(id * 31 + 5);
  const oy = (ih - ch) * hash(id * 57 + 11);
  ctx.drawImage(img, ox, oy, cw, ch, x, y, w, h);
}
