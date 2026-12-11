// Plan symbols for loose furniture, lamps, decor and plants: each piece is drawn from above in its
// true shape (a round table is a circle, a curved sofa an arc), in the item's own frame in mm:
// x along the width, z from the back (z = 0) to the front (z = depth).
import type { BuiltIn } from '../model/types';
import { param } from '../model/builtins';

export interface PlanPen {
  line: (x0: number, z0: number, x1: number, z1: number, c?: string) => void;
  rect: (x: number, z: number, w: number, d: number, c?: string, r?: number) => void;
  circle: (x: number, z: number, r: number, c?: string) => void;
  ellipse: (x: number, z: number, rx: number, rz: number, c?: string) => void;
  path: (d: string, c?: string) => void;
}

const BODY = 'sym body';
const THIN = 'sym thin';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A wavy closed outline (plants, organic rugs and tables). */
function wavy(cx: number, cz: number, rx: number, rz: number, lobes: number, depth: number, phase = 0) {
  const n = lobes * 8;
  let d = '';
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 - depth * (0.5 + 0.5 * Math.cos(a * lobes + phase));
    d += `${i ? 'L' : 'M'} ${(cx + Math.cos(a) * rx * k).toFixed(1)} ${(cz + Math.sin(a) * rz * k).toFixed(1)} `;
  }
  return `${d}Z`;
}

/** Draws the symbol for a furniture kind. Returns false for kinds it does not know (carpentry). */
export function furnitureSymbol(b: BuiltIn, pen: PlanPen): boolean {
  const { line, rect, circle, ellipse, path } = pen;
  const W = b.width, D = b.depth;
  const cx = W / 2, cz = D / 2;
  const r = Math.min(W, D) / 2;
  const s = (k: string) => param<string>(b, k);
  switch (b.kind) {
    case 'sofa': {
      const style = s('style');
      const arms = param<boolean>(b, 'arms') && style !== 'curved';
      const aw = arms ? clamp(W * 0.085, 120, 200) : 0;
      if (style === 'curved') {
        // A crescent: the back is the outer curve.
        const sag = Math.min(D * 0.45, W * 0.18);
        path(`M 0 ${D - 40} Q 0 0 ${cx} 0 Q ${W} 0 ${W} ${D - 40} Q ${W} ${D} ${W - 260} ${D - 30} Q ${cx} ${D - 30 - sag * 2} 260 ${D - 30} Q 0 ${D} 0 ${D - 40} Z`, BODY);
        path(`M 150 ${D - 180} Q 170 190 ${cx} 190 Q ${W - 170} 190 ${W - 150} ${D - 180}`, THIN);
        return true;
      }
      if (style === 'chaise') {
        const right = s('chaiseSide') !== 'left';
        const main = Math.min(D, 980) * 0.62 + 20;
        const cw = clamp(W * 0.36, 700, 1100);
        const x0 = right ? W - cw : 0;
        path(right
          ? `M 0 0 H ${W} V ${D} H ${x0} V ${main} H 0 Z`
          : `M 0 0 H ${W} V ${main} H ${cw} V ${D} H 0 Z`, BODY);
        line(aw, 170, W - aw, 170, THIN);
        line(x0 + (right ? 0 : cw), 170, x0 + (right ? 0 : cw), main, THIN);
        if (arms) line(right ? aw : W - aw, 0, right ? aw : W - aw, main, THIN);
        return true;
      }
      rect(0, 0, W, D, BODY, 60);
      line(aw, 170, W - aw, 170, THIN);
      if (arms) { line(aw, 0, aw, D, THIN); line(W - aw, 0, W - aw, D, THIN); }
      const n = Math.round(param<number>(b, 'seats')) || Math.max(1, Math.round((W - 2 * aw) / 750));
      for (let i = 1; i < n; i++) line(aw + (i * (W - 2 * aw)) / n, 170, aw + (i * (W - 2 * aw)) / n, D, THIN);
      return true;
    }
    case 'armchair': {
      const style = s('style');
      if (style === 'tub') {
        path(`M 0 ${D} V ${D * 0.45} Q 0 0 ${cx} 0 Q ${W} 0 ${W} ${D * 0.45} V ${D} Z`, BODY);
        path(`M 130 ${D} V ${D * 0.5} Q 130 150 ${cx} 150 Q ${W - 130} 150 ${W - 130} ${D * 0.5} V ${D}`, THIN);
      } else {
        rect(0, 0, W, D, BODY, 70);
        line(style === 'slipper' ? 0 : 120, 160, style === 'slipper' ? W : W - 120, 160, THIN);
        if (style !== 'slipper' && style !== 'sling') { line(120, 160, 120, D, THIN); line(W - 120, 160, W - 120, D, THIN); }
      }
      return true;
    }
    case 'dining-chair':
      rect(0, 40, W, D - 40, BODY, 70);
      path(`M 20 70 Q ${cx} -30 ${W - 20} 70`, 'sym');
      return true;
    case 'bench':
      rect(0, 0, W, D, BODY, 30);
      return true;
    case 'stool':
      if (s('style') === 'saddle') rect(0, 0, W, D, BODY, 60);
      else ellipse(cx, cz, W / 2, D / 2, BODY);
      return true;
    case 'coffee-table': {
      const shape = s('shape');
      if (shape === 'round') ellipse(cx, cz, W / 2, D / 2, BODY);
      else if (shape === 'pebble') path(wavy(cx, cz, W / 2, D / 2, 3, 0.12, 0.6), BODY);
      else if (shape === 'nest') { ellipse(W * 0.36, D * 0.42, W * 0.36, D * 0.42, BODY); ellipse(W * 0.74, D * 0.7, W * 0.26, D * 0.3, BODY); }
      else rect(0, 0, W, D, BODY, 20);
      return true;
    }
    case 'side-table': {
      const style = s('style');
      if (style === 'round' || style === 'drum' || style === 'stump') ellipse(cx, cz, W / 2, D / 2, BODY);
      else rect(0, 0, W, D, BODY, 12);
      return true;
    }
    case 'dining-table': {
      const shape = s('shape');
      if (shape === 'round' || shape === 'oval') ellipse(cx, cz, W / 2, D / 2, BODY);
      else rect(0, 0, W, D, BODY, shape === 'boat' ? Math.min(D * 0.3, 260) : 20);
      return true;
    }
    case 'console-table':
      rect(0, 0, W, D, BODY, 10);
      return true;
    case 'bed': {
      rect(0, 0, W, D, BODY, 30);
      const head = 90;
      line(0, head, W, head, 'sym');
      const n = W > 1300 ? 2 : 1;
      const pw = (W - 160 - (n - 1) * 60) / n;
      if (param<number>(b, 'pillows') > 0) for (let i = 0; i < n; i++) rect(80 + i * (pw + 60), head + 60, pw, 360, THIN, 70);
      // The turned-back duvet.
      line(0, D * 0.36, W, D * 0.36, THIN);
      path(`M ${W} ${D * 0.36} L ${W - 380} ${D * 0.36} L ${W} ${D * 0.36 + 380}`, THIN);
      return true;
    }
    case 'sideboard': case 'bookshelf': case 'display-cabinet':
      rect(0, 0, W, D, BODY);
      if (b.kind === 'bookshelf') { line(0, 0, W, D, THIN); line(W, 0, 0, D, THIN); } else line(0, D - 25, W, D - 25, THIN);
      return true;
    case 'rug': {
      const shape = s('shape');
      if (shape === 'round') { ellipse(cx, cz, W / 2, D / 2, 'sym rug'); ellipse(cx, cz, W / 2 - 90, D / 2 - 90, THIN); }
      else if (shape === 'organic') path(wavy(cx, cz, W / 2, D / 2, 3, 0.14, 1.1), 'sym rug');
      else {
        rect(0, 0, W, D, 'sym rug');
        if (Math.min(W, D) > 500) rect(90, 90, W - 180, D - 180, THIN);
        if (shape === 'runner' || param<boolean>(b, 'fringe')) {
          for (let x = 30; x < W; x += 70) { line(x, -60, x, 0, THIN); line(x, D, x, D + 60, THIN); }
        }
      }
      return true;
    }
    case 'cushion':
      if (s('shape') === 'round') circle(cx, cz, r, BODY); else rect(0, 0, W, D, BODY, Math.min(W, D) * 0.3);
      return true;
    case 'table-lamp': case 'floor-lamp': {
      if (b.kind === 'floor-lamp' && s('style') === 'arc') {
        circle(170, cz, 150, BODY);
        line(170, cz, W - 190, cz, 'sym');
        circle(W - 190, cz, 185, BODY);
        line(W - 190 - 90, cz, W - 190 + 90, cz, THIN); line(W - 190, cz - 90, W - 190, cz + 90, THIN);
        return true;
      }
      if (b.kind === 'floor-lamp' && s('style') === 'reading') {
        circle(130, cz, 125, BODY);
        line(130, cz, W - 110, cz, 'sym');
        circle(W - 110, cz, 78, BODY);
        return true;
      }
      circle(cx, cz, r, BODY);
      line(cx - r * 0.55, cz, cx + r * 0.55, cz, THIN); line(cx, cz - r * 0.55, cx, cz + r * 0.55, THIN);
      return true;
    }
    case 'pendant-lamp':
      if (s('style') === 'linear') { rect(0, cz - Math.max(20, D * 0.3), W, Math.max(40, D * 0.6), 'sym', 20); }
      else { ellipse(cx, cz, W / 2, D / 2, 'sym'); }
      line(cx - 60, cz, cx + 60, cz, THIN); line(cx, cz - 60, cx, cz + 60, THIN);
      return true;
    case 'ceiling-fan': {
      const n = clamp(Math.round(param<number>(b, 'blades')), 2, 6);
      circle(cx, cz, r, THIN);
      circle(cx, cz, 105, 'sym');
      for (let i = 0; i < n; i++) {
        const a = (i * Math.PI * 2) / n + 0.35;
        const ca = Math.cos(a), sa = Math.sin(a), wv = clamp(r * 0.1, 45, 75);
        path(`M ${cx + ca * 105 - sa * wv * 0.5} ${cz + sa * 105 + ca * wv * 0.5} L ${cx + ca * r - sa * wv} ${cz + sa * r + ca * wv} L ${cx + ca * r + sa * wv} ${cz + sa * r - ca * wv} L ${cx + ca * 105 + sa * wv * 0.5} ${cz + sa * 105 - ca * wv * 0.5}`, 'sym');
      }
      return true;
    }
    case 'wall-light':
      path(`M 0 0 H ${W} V ${D * 0.4} Q ${cx} ${D * 1.2} 0 ${D * 0.4} Z`, BODY);
      return true;
    case 'vase': case 'sculpture':
      ellipse(cx, cz, W / 2, D / 2, BODY);
      if (b.kind === 'vase' && s('stems') !== 'none') for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.4; line(cx, cz, cx + Math.cos(a) * W * 0.75, cz + Math.sin(a) * D * 0.75, THIN); }
      return true;
    case 'books':
      rect(0, 0, W, D, BODY, 6);
      line(W * 0.12, D * 0.2, W * 0.88, D * 0.2, THIN);
      return true;
    case 'artwork': case 'tv': case 'standing-mirror':
      rect(0, 0, W, Math.max(D, 30), BODY);
      return true;
    case 'screen': {
      const n = clamp(Math.round(param<number>(b, 'panels')), 1, 6);
      const zig = param<boolean>(b, 'zigzag') && n > 1;
      const pw = W / n, off = zig ? Math.sin((16 * Math.PI) / 180) * pw * 0.5 : 0;
      let d = '';
      for (let i = 0; i <= n; i++) d += `${i ? 'L' : 'M'} ${i * pw} ${cz + (i % 2 ? off : -off)} `;
      path(d, 'sym heavy');
      return true;
    }
    case 'plant': {
      const species = s('species');
      const spiky = species === 'palm' || species === 'fern' || species === 'grass' || species === 'snake' || species === 'bamboo';
      path(wavy(cx, cz, W / 2, D / 2, spiky ? 11 : 7, spiky ? 0.45 : 0.2, 0.3), 'sym leafy');
      circle(cx, cz, clamp(r * 0.3, 40, 200), THIN);
      if (spiky) for (let i = 0; i < 11; i++) { const a = (i * Math.PI * 2) / 11 + 0.3 / 11 + Math.PI / 11; line(cx, cz, cx + Math.cos(a) * W * 0.46, cz + Math.sin(a) * D * 0.46, THIN); }
      return true;
    }
    default:
      return false;
  }
}
