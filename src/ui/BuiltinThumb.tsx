// A small front-elevation drawing of a built-in for the Carpentry panel's tiles: the item's true
// proportions (width × height) with its doors, drawers, basins, porthole and so on sketched in,
// so items read at a glance the way a material swatch does. Pure SVG, drawn in currentColor.
import type { ReactNode } from 'react';
import type { BuiltInKind } from '../model/types';
import { splitLeaves } from '../model/builtins';

export interface ThumbSpec {
  kind: BuiltInKind;
  width: number;
  height: number;
  params?: Record<string, number | string | boolean>;
}

const VB = 100; // viewBox size
const PAD = 9;

export function BuiltinThumb({ spec, size = 64 }: { spec: ThumbSpec; size?: number }) {
  const { kind, params = {} } = spec;
  const W = Math.max(1, spec.width), H = Math.max(1, spec.height);
  const k = (VB - 2 * PAD) / Math.max(W, H);
  const w = W * k, h = H * k;
  const ox = (VB - w) / 2, oy = (VB - h) / 2;
  const els: ReactNode[] = [];
  // Item-local coordinates: x from the left, y UP from the bottom, both in mm.
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => oy + h - y * k;
  const n = (v: unknown, d: number) => (typeof v === 'number' ? v : d);
  const s = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
  const rect = (x: number, y: number, rw: number, rh: number, cls = 'ln', r = 0) =>
    els.push(<rect key={els.length} x={X(x)} y={Y(y + rh)} width={Math.max(0.1, rw * k)} height={Math.max(0.1, rh * k)} rx={r * k} className={cls} />);
  const line = (x0: number, y0: number, x1: number, y1: number, cls = 'ln') =>
    els.push(<line key={els.length} x1={X(x0)} y1={Y(y0)} x2={X(x1)} y2={Y(y1)} className={cls} />);
  const circle = (cx: number, cy: number, r: number, cls = 'ln') =>
    els.push(<circle key={els.length} cx={X(cx)} cy={Y(cy)} r={r * k} className={cls} />);
  const ellipse = (cx: number, cy: number, rx: number, ry: number, cls = 'ln') =>
    els.push(<ellipse key={els.length} cx={X(cx)} cy={Y(cy)} rx={rx * k} ry={ry * k} className={cls} />);
  const path = (d: string, cls = 'ln') => els.push(<path key={els.length} d={d} className={cls} />);
  const tick = (x: number, y: number, vertical: boolean, len: number) =>
    vertical ? line(x, y - len / 2, x, y + len / 2, 'hd') : line(x - len / 2, y, x + len / 2, y, 'hd');

  /** Door leaves in [x0,x1]×[y0,y1] with a handle tick on each opening edge. */
  const doors = (x0: number, x1: number, y0: number, y1: number, count = 0, maxLeaf = 600) => {
    const leaves = splitLeaves(x0, x1, maxLeaf, count);
    leaves.forEach(([a, c], i) => {
      if (i > 0) line(a, y0, a, y1, 'thin');
      const right = leaves.length > 1 && i % 2 === 0 && !(i === leaves.length - 1);
      const hx = right ? c - Math.min(60, (c - a) * 0.15) : a + Math.min(60, (c - a) * 0.15);
      tick(hx, (y0 + y1) / 2, true, Math.min(240, (y1 - y0) * 0.3));
    });
  };
  /** A stack of drawers with a handle tick on each. */
  const drawerStack = (x0: number, x1: number, y0: number, y1: number, count: number) => {
    const dh = (y1 - y0) / count;
    for (let i = 0; i < count; i++) {
      if (i > 0) line(x0, y0 + i * dh, x1, y0 + i * dh, 'thin');
      tick((x0 + x1) / 2, y0 + (i + 0.72) * dh, false, Math.min(200, (x1 - x0) * 0.35));
    }
  };
  const body = (cls = 'body', r = 0) => rect(0, 0, W, H, cls, r);

  switch (kind) {
    case 'kitchen-base': {
      const pl = 100, top = 30;
      body();
      line(0, pl, W, pl, 'thin');
      rect(-20, H - top, W + 40, top, 'top');
      const dw = Math.min(600, W / 3);
      drawerStack(0, dw, pl, H - top, 3);
      line(dw, pl, dw, H - top, 'thin');
      doors(dw, W, pl, H - top);
      break;
    }
    case 'kitchen-wall':
      body();
      doors(0, W, 0, H);
      break;
    case 'kitchen-tall': {
      body();
      const ov = Math.min(595, W - 40);
      rect((W - ov) / 2, 850, ov, 595, 'fill2');
      line(0, 850 + 595 + 30, W, 850 + 595 + 30, 'thin');
      break;
    }
    case 'fridge': {
      body();
      const fh = Math.min(H, n(params.fridgeHeight, 1800));
      const st = s(params.style, '2door');
      rect(25, 10, W - 50, fh - 10, 'fill2', 15);
      if (st === 'side') line(W / 2, 10, W / 2, fh, 'thin');
      else if (st !== 'single') line(25, fh * 0.38, W - 25, fh * 0.38, 'thin');
      tick(st === 'side' ? W / 2 - 50 : 80, fh * 0.6, true, fh * 0.25);
      if (H - fh > 250) line(0, fh + 40, W, fh + 40, 'thin');
      break;
    }
    case 'cooker-hood':
      if (s(params.style, 'chimney') === 'slimline') { body(); break; }
      path(`M ${X(0)} ${Y(0)} L ${X(W)} ${Y(0)} L ${X(W * 0.68)} ${Y(H * 0.28)} L ${X(W * 0.32)} ${Y(H * 0.28)} Z`, 'body');
      rect(W * 0.36, H * 0.28, W * 0.28, H * 0.72, 'body');
      break;
    case 'wardrobe': {
      body();
      const top = n(params.topCabinet, 0);
      const pl = n(params.plinth, 80);
      if (pl > 0) line(0, pl, W, pl, 'thin');
      if (top > 0) line(0, H - top, W, H - top, 'thin');
      if (s(params.doors, 'swing') === 'sliding') {
        const np = Math.max(2, n(params.leaves, 0) || (W <= 1900 ? 2 : 3));
        for (let i = 1; i < np; i++) line((W * i) / np, pl, (W * i) / np, H - top, 'thin');
      } else doors(0, W, pl, H - top, n(params.leaves, 0));
      break;
    }
    case 'walk-in': {
      const nb = n(params.bays, 0) || Math.max(1, Math.ceil(W / 900));
      for (let i = 0; i <= nb; i++) line((W * i) / nb, 0, (W * i) / nb, H);
      line(0, H, W, H);
      line(0, 60, W, 60, 'thin');
      for (let i = 0; i < nb; i++) {
        const a = (W * i) / nb, c = (W * (i + 1)) / nb;
        line(a, H - 330, c, H - 330, 'thin');
        if (i % 2 === 0) line(a + 40, H - 400, c - 40, H - 400, 'hd');
        else for (let y = 400; y < H - 400; y += 380) line(a, y, c, y, 'thin');
      }
      break;
    }
    case 'tv-console': {
      body();
      if (W >= 1200 && params.niche !== false) {
        rect(W / 2 - 300, 0, 600, H, 'hole');
        doors(0, W / 2 - 300, 0, H);
        doors(W / 2 + 300, W, 0, H);
      } else doors(0, W, 0, H);
      break;
    }
    case 'shelving': {
      const ns = Math.max(1, n(params.shelves, 4));
      if (params.sides !== false) { line(0, 0, 0, H); line(W, 0, W, H); }
      for (let i = 0; i < ns; i++) {
        const y = ns === 1 ? 0 : (i * (H - 25)) / (ns - 1);
        rect(0, y, W, 25, 'top');
      }
      break;
    }
    case 'shoe-cabinet':
      body();
      rect(0, H - 20, W, 20, 'top');
      doors(0, W, 0, H - 20, n(params.leaves, 0), 450);
      break;
    case 'desk': {
      const t = n(params.thickness, 25);
      rect(0, H - t, W, t, 'top');
      line(0, 0, 0, H - t);
      line(W, 0, W, H - t);
      if (params.pedestal !== false) { rect(W - 420, 0, 400, Math.min(600, H - t - 20), 'body'); drawerStack(W - 420, W - 20, 0, Math.min(600, H - t - 20), 3); }
      break;
    }
    case 'platform-bed': {
      rect(0, 0, W, H, 'body');
      if (params.mattress !== false) rect(50, H, W - 100, 250, 'fill2', 40);
      const hb = n(params.headboard, 0);
      if (hb > 0) rect(0, H, W, hb, 'body');
      if (params.drawers !== false) drawerStack(0, W, 0, H, 1);
      break;
    }
    case 'bay-seat':
      body();
      if (params.cushion !== false) rect(30, H, W - 60, 80, 'fill2', 30);
      if (params.drawers !== false) { doors(0, W, 0, H, 0, 700); }
      break;
    case 'drawer-unit': {
      const pl = n(params.plinth, 60);
      const cols = Math.max(1, n(params.columns, 1));
      body();
      if (pl > 0) line(0, pl, W, pl, 'thin');
      for (let i = 0; i < cols; i++) {
        if (i > 0) line((W * i) / cols, pl, (W * i) / cols, H, 'thin');
        drawerStack((W * i) / cols, (W * (i + 1)) / cols, pl, H, Math.max(1, n(params.drawers, 4)));
      }
      break;
    }
    case 'vanity': {
      body();
      rect(-10, H - 20, W + 20, 20, 'top');
      if (s(params.fronts, 'drawers') === 'drawers') drawerStack(0, W, 0, H - 20, 2);
      else doors(0, W, 0, H - 20);
      if (s(params.basin, 'vessel') === 'vessel') path(`M ${X(W / 2 - 220)} ${Y(H)} Q ${X(W / 2)} ${Y(H + 260)} ${X(W / 2 + 220)} ${Y(H)} Z`, 'fill2');
      break;
    }
    case 'mirror-cabinet':
      body('mirror');
      doors(0, W, 0, H);
      line(W * 0.2, H * 0.35, W * 0.4, H * 0.7, 'thin');
      break;
    case 'mirror':
      if (s(params.shape, 'rect') === 'round') ellipse(W / 2, H / 2, W / 2, H / 2, 'mirror');
      else rect(0, 0, W, H, 'mirror', 15);
      line(W * 0.25, H * 0.35, W * 0.5, H * 0.7, 'thin');
      line(W * 0.4, H * 0.3, W * 0.6, H * 0.55, 'thin');
      break;
    case 'wc': {
      // Pan seen from the front, flush plate above.
      path(`M ${X(0)} ${Y(H)} L ${X(W)} ${Y(H)} L ${X(W * 0.82)} ${Y(H * 0.25)} Q ${X(W / 2)} ${Y(0)} ${X(W * 0.18)} ${Y(H * 0.25)} Z`, 'fill2');
      rect(-10, H, W + 20, 30, 'top', 10);
      break;
    }
    case 'basin': {
      path(`M ${X(0)} ${Y(H)} L ${X(W)} ${Y(H)} Q ${X(W)} ${Y(H - 180)} ${X(W / 2)} ${Y(H - 200)} Q ${X(0)} ${Y(H - 180)} ${X(0)} ${Y(H)} Z`, 'fill2');
      if (s(params.type, 'wall-hung') === 'pedestal') rect(W / 2 - 90, 0, 180, H - 190, 'fill2', 30);
      line(W / 2, H, W / 2, H + 120, 'hd');
      break;
    }
    case 'shower': {
      const layout = s(params.layout, 'straight');
      if (layout !== 'none') {
        rect(0, 0, W, H, 'glass');
        if (s(params.door, 'swing') !== 'fixed') line(W * 0.55, 0, W * 0.55, H, 'thin');
      }
      if (params.mixer !== false) {
        line(W * 0.3, H * 0.55, W * 0.3, H + 100, 'hd');
        line(W * 0.3, H + 100, W * 0.42, H + 100, 'hd');
        rect(W * 0.38, H + 60, 160, 25, 'fill2', 8);
      }
      break;
    }
    case 'bathtub':
      rect(0, 0, W, H, 'fill2', 40);
      line(0, H - 60, W, H - 60, 'thin');
      break;
    case 'towel-rail':
      if (s(params.style, 'double') === 'ladder') {
        line(0, 0, 0, H); line(W, 0, W, H);
        for (let y = 60; y < H; y += 110) line(0, y, W, y, 'hd');
      } else {
        rect(0, 0, W, H, 'body', H / 2);
      }
      break;
    case 'floor-trap':
      rect(0, 0, W, H, 'body');
      for (let i = 1; i < 5; i++) line((W * i) / 5, 0, (W * i) / 5, H, 'thin');
      break;
    case 'aircon': {
      rect(0, 0, W, H, 'body', 40);
      line(W * 0.05, H * 0.22, W * 0.95, H * 0.22, 'hd');
      rect(W - 120, H * 0.55, 60, 20, 'fill2');
      break;
    }
    case 'water-heater':
      if (s(params.type, 'storage') === 'instant') { rect(0, 0, W, H, 'body', 25); circle(W / 2, H * 0.4, 22); }
      else rect(0, 0, W, H, 'body', H / 2);
      break;
    case 'refuse-chute': {
      body();
      const side = s(params.hopper, 'front');
      const hw = Math.min(n(params.hopperWidth, 400), W - 80), hh = n(params.hopperHeight, 330), y0 = n(params.hopperAt, 800);
      if (side === 'front') { rect((W - hw) / 2, y0, hw, hh, 'fill2', 12); tick(W / 2, y0 + hh - 55, false, hw * 0.4); }
      else if (side !== 'none') rect(side === 'left' ? -40 : W, y0, 40, hh, 'fill2');
      break;
    }
    case 'washer': {
      const unit = (y0: number, uh: number) => {
        rect(0, y0, W, uh, 'body', 20);
        line(0, y0 + uh - 130, W, y0 + uh - 130, 'thin');
        const r = Math.min(W * 0.34, (uh - 150) * 0.38);
        circle(W / 2, y0 + (uh - 130) * 0.5, r, 'fill2');
        circle(W / 2, y0 + (uh - 130) * 0.5, r * 0.72, 'glass');
        circle(W * 0.22, y0 + uh - 65, 25);
      };
      if (s(params.type, 'washer') === 'stack') { unit(0, H / 2 - 5); unit(H / 2 + 5, H / 2 - 5); }
      else unit(0, H);
      break;
    }
    case 'custom': {
      const fronts = s(params.fronts, 'doors');
      const pl = Math.max(0, Math.min(n(params.plinth, 0), H - 60));
      const count = n(params.count, 0);
      if (fronts === 'panel') { rect(0, pl, W, H - pl, 'fill2', 8); if (pl) rect(20, 0, W - 40, pl, 'body'); break; }
      body(fronts === 'open' ? 'ln' : 'body');
      if (pl > 0) line(0, pl, W, pl, 'thin');
      if (fronts === 'drawers') { drawerStack(0, W, pl, H, count > 0 ? count : Math.max(1, Math.round((H - pl) / 220))); break; }
      if (fronts === 'open') {
        const ns = Math.max(0, n(params.shelves, 2));
        for (let i = 1; i <= ns; i++) line(0, pl + ((H - pl) * i) / (ns + 1), W, pl + ((H - pl) * i) / (ns + 1));
        break;
      }
      if (fronts === 'glass') {
        const leaves = splitLeaves(0, W, 600, count);
        for (const [a, c] of leaves) rect(a + 45, pl + 45, c - a - 90, H - pl - 90, 'glass');
      }
      doors(0, W, pl, H, count);
      break;
    }
    default:
      body();
  }
  return (
    <svg className="bi-thumb" width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} aria-hidden>
      <g>{els}</g>
    </svg>
  );
}
