// Loose furniture in 3D: sofas, chairs, tables, beds, sideboards, shelving, rugs and cushions,
// as true-size parametric shapes in the same local frame as carpentry (mm: x along the width,
// y up from the underside, z from the back, which is the wall side, to the front).
//
// The shapes are deliberately soft: cushions are rounded boxes that overlap a little, legs taper,
// tops have eased edges. Hard-edged boxes are what makes a furnished room look like a diagram.
import * as THREE from 'three/webgpu';
import type { BuiltIn } from '../model/types';
import { param, splitLeaves } from '../model/builtins';
import type { Parts } from './builtins3d';
import { ball, block, cushion, leg, legs4, ovalShape, post, put, ring, rng, slab, soft, softAt } from './furnitureKit';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------------------------------------------------------------------------------------------
// Seating
// ---------------------------------------------------------------------------------------------

/** Scatter cushions along the back of a seat between x0 and x1. */
function scatter(P: Parts, b: BuiltIn, n: number, x0: number, x1: number, seatTop: number, zBack: number) {
  if (n <= 0) return;
  const r = rng(b.id + 'sc');
  // Fill from the two ends towards the middle, as people arrange them.
  for (let i = 0; i < n; i++) {
    const fromLeft = i % 2 === 0;
    const k = Math.floor(i / 2);
    const size = 440 - k * 50 + r() * 30;
    const x = fromLeft ? x0 + 230 + k * 330 : x1 - 230 - k * 330;
    if (x < x0 + 150 || x > x1 - 150) continue;
    cushion(P, 'accent', x, seatTop - 15, zBack + 120 + k * 40, size, size, 130, 24 + r() * 10, (fromLeft ? 1 : -1) * (8 + r() * 14));
  }
}

/** A straight sofa body between x = 0 and W with a seat `Dm` deep; shared by sofas and club chairs. */
function sofaBody(P: Parts, _b: BuiltIn, W: number, Dm: number, H: number, o: { arms: boolean; legH: number; seatTop: number; seats: number; armW?: number; backT?: number; tall?: boolean }) {
  const { legH, seatTop } = o;
  const armW = o.arms ? o.armW ?? clamp(W * 0.085, 120, 200) : 0;
  const backT = o.backT ?? 170;
  const armH = Math.min(H - 60, seatTop + 190);
  const baseTop = seatTop - 150;
  // Base, back and arms.
  softAt(P, 'cushion', 0, W, legH, baseTop, 0, Dm - 10, 35);
  softAt(P, 'cushion', armW * 0.3, W - armW * 0.3, legH, H - 110, 0, backT, 60);
  if (o.arms) {
    softAt(P, 'cushion', 0, armW, legH, armH, 0, Dm, 60);
    softAt(P, 'cushion', W - armW, W, legH, armH, 0, Dm, 60);
  }
  // Seat and back cushions, one of each per seat.
  const n = Math.max(1, o.seats);
  const sw = (W - 2 * armW) / n;
  for (let i = 0; i < n; i++) {
    const x0 = armW + i * sw, x1 = x0 + sw;
    softAt(P, 'cushion', x0 + 4, x1 - 4, baseTop - 10, seatTop, backT - 20, Dm - 4, 50);
    const bh = H - seatTop + 20;
    put(P, 'cushion', soft(sw - 14, bh, 190, 75, 4), (x0 + x1) / 2, seatTop - 30 + bh / 2, backT + 60, 0, -10);
  }
  return { armW, backT };
}

function feet(P: Parts, _b: BuiltIn, x0: number, x1: number, z0: number, z1: number, legH: number, style: string) {
  if (legH <= 0) return;
  if (style === 'plinth') P.box('frame', x0 + 40, x1 - 40, 0, legH, z0 + 40, z1 - 50);
  else legs4(P, 'frame', x0, x1, z0, z1, legH + 15, 22, 70, { taper: 0.6, splay: 6 });
}

function sofa(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const legStyle = param<string>(b, 'legs');
  const arms = param<boolean>(b, 'arms');
  const nScatter = Math.round(param<number>(b, 'scatter'));
  const legH = legStyle === 'timber' ? 120 : legStyle === 'plinth' ? 60 : 0;
  const auto = Math.max(1, Math.round((W - 300) / 700));
  const seats = Math.round(param<number>(b, 'seats')) || auto;

  if (style === 'curved') {
    // Blocks set round an arc: back at z = 0 in the middle, the two ends swinging forward.
    const depth = clamp(D * 0.72, 600, 900);
    const sag = Math.max(40, D - depth);
    const R = (W * W / 4 + sag * sag) / (2 * sag);
    const phi = Math.asin(Math.min(1, W / 2 / R));
    const n = Math.max(5, Math.round((2 * phi * R) / 330));
    const seatTop = clamp(H * 0.56, 360, 440);
    for (let i = 0; i < n; i++) {
      const th = -phi + ((i + 0.5) * 2 * phi) / n;
      const deg = (th * 180) / Math.PI;
      const at = (rho: number): [number, number] => [W / 2 + rho * Math.sin(th), R - rho * Math.cos(th)];
      const tw = (rho: number) => (2 * rho * Math.tan(phi / n)) + 26;
      const end = i === 0 || i === n - 1;
      let [x, z] = at(R - depth / 2);
      if (legH > 0) put(P, 'frame', block(tw(R - depth / 2) - 60, legH, depth - 120), x, legH / 2, z, -deg);
      put(P, 'cushion', soft(tw(R - depth / 2), seatTop - legH, depth, 70, 4), x, legH + (seatTop - legH) / 2, z, -deg);
      [x, z] = at(R - 110);
      const bh = (end && arms ? H - 60 : H) - seatTop + 60;
      put(P, 'cushion', soft(tw(R - 110), bh, 220, 90, 4), x, seatTop - 60 + bh / 2, z, -deg, -6);
    }
    scatter(P, b, nScatter, W * 0.2, W * 0.8, seatTop, 260);
    return;
  }

  if (style === 'platform') {
    // A timber platform wider than its cushions, which leaves a ledge to put a cup on.
    const baseH = clamp(H * 0.26, 120, 200);
    const ledge = clamp(W * 0.14, 200, 420);
    P.rbox('frame', 0, W, 30, baseH, 0, D, 6);
    P.box('frame', 60, W - 60, 0, 30, 60, D - 60);
    const seatTop = baseH + 210;
    const cw = (W - ledge) / seats;
    for (let i = 0; i < seats; i++) {
      softAt(P, 'cushion', 10 + i * cw, i * cw + cw + 4, baseH, seatTop, 40, D - 30, 70);
      const bh = Math.max(220, H - seatTop + 30);
      put(P, 'cushion', soft(cw - 20, bh, 200, 85, 4), 10 + i * cw + cw / 2, seatTop - 30 + bh / 2, 150, 0, -12);
    }
    scatter(P, b, nScatter, 0, W - ledge, seatTop, 250);
    return;
  }

  const seatTop = clamp(H * 0.56, 380, 450);
  if (style === 'chesterfield') {
    const roll = 95;
    softAt(P, 'cushion', 0, W, legH, seatTop - 140, 0, D - 10, 35);
    softAt(P, 'cushion', 0, W, legH, H - roll, 0, 190, 50);
    P.cyl('cushion', 'x', [W / 2, H - roll, 105], roll, W - 40, 20);
    for (const x of [roll, W - roll]) {
      softAt(P, 'cushion', x - roll, x + roll, legH, H - roll, 0, D, 50);
      P.cyl('cushion', 'z', [x, H - roll, D / 2], roll, D - 30, 20);
      put(P, 'cushion', ball(roll, roll, 40), x, H - roll, D - 15);
    }
    const sw = (W - 4 * roll) / seats;
    for (let i = 0; i < seats; i++) softAt(P, 'cushion', 2 * roll + i * sw + 3, 2 * roll + (i + 1) * sw - 3, seatTop - 150, seatTop, 170, D - 4, 50);
    // Deep buttons on the back.
    const rows = 2, cols = Math.max(3, Math.round((W - 4 * roll) / 260));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) put(P, 'frame', ball(11), 2 * roll + ((c + 0.5 + (r % 2) * 0.5) * (W - 4 * roll)) / (cols + 0.5), seatTop + 90 + r * 130, 192);
    for (const x of [70, W - 70]) for (const z of [70, D - 70]) put(P, 'frame', ball(34, legH * 0.55, 34), x, legH * 0.5, z);
    scatter(P, b, nScatter, 2 * roll, W - 2 * roll, seatTop, 210);
    return;
  }

  const chaise = style === 'chaise';
  const Dm = chaise ? Math.min(D, clamp(D * 0.6, 880, 1000)) : D;
  const { armW, backT } = sofaBody(P, b, W, Dm, H, { arms, legH, seatTop, seats });
  feet(P, b, 0, W, 0, Dm, legH, legStyle);
  if (chaise && D > Dm + 100) {
    const cw = clamp(W * 0.36, 700, 1100);
    const right = param<string>(b, 'chaiseSide') !== 'left';
    const x0 = right ? W - armW - cw : armW, x1 = x0 + cw;
    softAt(P, 'cushion', x0, x1, legH, seatTop - 150, Dm - 40, D, 35);
    softAt(P, 'cushion', x0 + 4, x1 - 4, seatTop - 160, seatTop, Dm - 30, D - 4, 50);
    feet(P, b, x0, x1, Dm, D, legH, legStyle);
  }
  scatter(P, b, nScatter, armW, W - armW, seatTop, backT + 40);
}

/** Blocks set round part of a circle: the wrap-round back of a tub chair. */
function tubBack(P: Parts, cx: number, cz: number, rho: number, y0: number, hBack: number, hArm: number, spread = 118, t = 150) {
  const n = 11;
  for (let i = 0; i < n; i++) {
    const deg = -spread + (i * 2 * spread) / (n - 1);
    const th = (deg * Math.PI) / 180;
    const h = lerp(hBack, hArm, Math.pow(Math.abs(deg) / spread, 1.6));
    const tw = (2 * rho * Math.tan(((spread * Math.PI) / 180) / (n - 1))) + 40;
    put(P, 'cushion', soft(tw, h - y0, t, 60, 3), cx + rho * Math.sin(th), y0 + (h - y0) / 2, cz - rho * Math.cos(th), -deg, -5);
  }
}

function armchair(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const swivel = param<boolean>(b, 'swivel');
  const seatTop = clamp(H * 0.55, 360, 440);
  const legH = swivel ? 110 : 130;
  const base = () => {
    if (swivel) {
      put(P, 'frame', post(W * 0.3, W * 0.3, 22, 36), W / 2, 11, D / 2);
      put(P, 'frame', post(36, 36, legH, 20), W / 2, legH / 2, D / 2);
    } else legs4(P, 'frame', 0, W, 0, D, legH + 15, 20, 110, { taper: 0.55, splay: 8 });
  };
  switch (style) {
    case 'club': case 'slipper': case 'wing': {
      const arms = style !== 'slipper';
      const { armW } = sofaBody(P, b, W, D, H, { arms, legH, seatTop, seats: 1, armW: arms ? clamp(W * 0.17, 110, 170) : 0 });
      if (style === 'wing') {
        const armH = Math.min(H - 60, seatTop + 190);
        for (const x of [0, W - armW * 0.75]) softAt(P, 'cushion', x, x + armW * 0.75, armH - 60, H - 90, 40, D * 0.5, 45);
      }
      base();
      if (param<number>(b, 'scatter') > 0) cushion(P, 'accent', W / 2, seatTop - 10, 300, 400, 400, 120, 28);
      return;
    }
    case 'sling': {
      // Timber side frames with a leather sling between them.
      for (const x of [35, W - 35]) {
        leg(P, 'frame', x, D - 90, seatTop + 190, 20, { taper: 0.8, splayZ: 8 });
        leg(P, 'frame', x, 120, seatTop + 60, 20, { taper: 0.8, splayZ: -14 });
        put(P, 'frame', soft(46, 30, D - 120, 12), x, seatTop + 195, D / 2 + 10, 0, 4);
      }
      P.cyl('frame', 'x', [W / 2, seatTop - 60, D - 130], 14, W - 70, 12);
      P.cyl('frame', 'x', [W / 2, H - 40, 60], 14, W - 70, 12);
      put(P, 'cushion', soft(W - 110, 34, D * 0.62, 14), W / 2, seatTop - 30, D * 0.56, 0, -10);
      put(P, 'cushion', soft(W - 110, H - seatTop + 60, 34, 14), W / 2, (H + seatTop) / 2 - 30, 150, 0, -20);
      put(P, 'cushion', soft(W - 150, 110, 90, 40), W / 2, H - 110, 150, 0, -20);
      return;
    }
    default: {
      // Tub: a round seat inside a wrap-round back that drops to arm height at the front.
      const rho = Math.min(W, D) / 2 - 75;
      const cx = W / 2, cz = D / 2 + 10;
      put(P, 'cushion', post(rho + 55, rho + 70, seatTop - 150 - legH, 36), cx, legH + (seatTop - 150 - legH) / 2, cz);
      put(P, 'cushion', soft(rho * 1.75, 170, rho * 1.75, 80, 5), cx, seatTop - 85, cz + 10);
      tubBack(P, cx, cz, rho, legH, H, seatTop + 170);
      base();
      if (param<number>(b, 'scatter') > 0) cushion(P, 'accent', cx, seatTop - 10, cz - rho + 150, 380, 380, 110, 26);
    }
  }
}

function diningChair(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const arms = param<boolean>(b, 'arms');
  const seatTop = clamp(H * 0.57, 420, 480);
  const lean = 9; // back posts lean back by this many degrees above the seat
  const backZ = 35;
  const backPost = (x: number, r = 15) => {
    leg(P, 'frame', x, backZ + 25, seatTop - 20, r, { taper: 0.7, splayZ: -7 });
    put(P, 'frame', post(r, r * 0.8, H - seatTop + 20, 12), x, (H + seatTop) / 2 - 10, backZ + 25 - Math.tan((lean * Math.PI) / 180) * (H - seatTop) / 2, 0, -lean);
  };
  const frontLegs = (r = 15) => { for (const x of [45, W - 45]) leg(P, 'frame', x, D - 45, seatTop - 20, r, { taper: 0.65, splayZ: 4 }); };
  const zTop = backZ + 25 - Math.tan((lean * Math.PI) / 180) * (H - seatTop);

  if (style === 'shell') {
    // A one-piece upholstered shell on slim metal legs.
    put(P, 'cushion', soft(W - 20, 70, D - 60, 34, 4), W / 2, seatTop - 35, D / 2 + 20);
    tubBack(P, W / 2, D / 2 + 20, Math.min(W, D) / 2 - 45, seatTop - 40, H, seatTop + (arms ? 190 : 60), 100, 60);
    legs4(P, 'frame', 20, W - 20, 60, D - 10, seatTop - 60, 10, 60, { taper: 0.7, splay: 9 });
    return;
  }
  if (style === 'wishbone') {
    frontLegs(17);
    for (const x of [70, W - 70]) leg(P, 'frame', x, 70, seatTop + 120, 16, { taper: 0.75, splayZ: -6 });
    // Woven seat on four rails, a steam-bent top rail that is also the arms, and the Y splat.
    softAt(P, 'cushion', 40, W - 40, seatTop - 40, seatTop, 60, D - 30, 16);
    const top = H - 20;
    P.tube('frame', [[30, top - 70, D * 0.62], [50, top - 20, D * 0.25], [W * 0.28, top, 35], [W / 2, top + 4, 22], [W * 0.72, top, 35], [W - 50, top - 20, D * 0.25], [W - 30, top - 70, D * 0.62]], 15, 40);
    P.tube('frame', [[W / 2, seatTop - 10, 60], [W / 2, seatTop + 120, 45], [W / 2 - 70, top - 10, 28]], 9, 12);
    P.tube('frame', [[W / 2, seatTop + 120, 45], [W / 2 + 70, top - 10, 28]], 9, 8);
    for (const y of [seatTop * 0.45]) { P.cyl('frame', 'x', [W / 2, y, D - 45], 9, W - 90, 10); P.cyl('frame', 'z', [48, y + 40, D / 2 + 10], 9, D - 120, 10); P.cyl('frame', 'z', [W - 48, y + 40, D / 2 + 10], 9, D - 120, 10); }
    return;
  }
  frontLegs();
  backPost(42);
  backPost(W - 42);
  // Seat rails and seat.
  P.box('frame', 35, W - 35, seatTop - 75, seatTop - 25, 45, D - 35);
  if (style === 'upholstered') softAt(P, 'cushion', 14, W - 14, seatTop - 55, seatTop + 12, 30, D - 8, 28);
  else if (style === 'rattan') softAt(P, 'cushion', 30, W - 30, seatTop - 30, seatTop, 40, D - 20, 10);
  else softAt(P, 'frame', 18, W - 18, seatTop - 28, seatTop, 25, D - 10, 10);
  // Back.
  const by0 = seatTop + 130, by1 = H - 10;
  const zAt = (y: number) => backZ + 25 - Math.tan((lean * Math.PI) / 180) * (y - seatTop);
  if (style === 'upholstered') {
    put(P, 'cushion', soft(W - 50, by1 - by0 + 60, 60, 26, 4), W / 2, (by0 + by1) / 2 + 10, zAt((by0 + by1) / 2) + 18, 0, -lean);
  } else if (style === 'rattan') {
    put(P, 'frame', soft(W - 60, 45, 28, 10), W / 2, by1 - 22, zAt(by1 - 22), 0, -lean);
    put(P, 'frame', soft(W - 60, 35, 26, 10), W / 2, by0, zAt(by0), 0, -lean);
    put(P, 'cushion', block(W - 96, by1 - by0 - 50, 6), W / 2, (by0 + by1) / 2 - 5, zAt((by0 + by1) / 2), 0, -lean);
  } else {
    put(P, 'frame', soft(W - 60, 70, 26, 10), W / 2, by1 - 35, zAt(by1 - 35), 0, -lean);
    const n = 4;
    for (let i = 0; i < n; i++) put(P, 'frame', block(26, by1 - seatTop - 60, 14), 84 + (i * (W - 168)) / (n - 1), (by1 + seatTop) / 2, zAt((by1 + seatTop) / 2), 0, -lean);
  }
  if (arms) {
    for (const x of [28, W - 28]) {
      put(P, 'frame', soft(40, 26, D - 150, 10), x, seatTop + 210, D / 2 - 10);
      leg(P, 'frame', x, D - 110, 235, 13, { taper: 1, y0: seatTop - 20 });
    }
  }
  void zTop;
}

function bench(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const padded = param<boolean>(b, 'padded');
  const pad = padded ? 55 : 0;
  const top = H - pad;
  if (style === 'block') P.rbox('frame', 0, W, 0, top, 0, D, 14);
  else if (style === 'slab') {
    P.rbox('frame', 0, W, top - 45, top, 0, D, 5);
    for (const x of [W * 0.1, W * 0.9]) P.rbox('frame', x - 22, x + 22, 0, top - 45, 25, D - 25, 4);
    P.box('frame', W * 0.1, W * 0.9, top - 160, top - 110, D / 2 - 15, D / 2 + 15);
  } else {
    P.rbox('frame', 0, W, top - 38, top, 0, D, 8);
    legs4(P, 'frame', 0, W, 0, D, top - 30, 22, 60, { taper: 0.6, splay: 7 });
  }
  if (padded) softAt(P, 'cushion', 6, W - 6, top - 8, H, 6, D - 6, 26);
}

function stool(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const cx = W / 2, cz = D / 2, r = Math.min(W, D) / 2;
  const tripod = (h: number, legR: number, spread: number) => {
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 + Math.PI / 6;
      leg(P, 'frame', cx + Math.cos(a) * r * 0.55, cz + Math.sin(a) * r * 0.55, h, legR, { taper: 0.7, splayX: Math.cos(a) * spread, splayZ: Math.sin(a) * spread });
    }
  };
  switch (style) {
    case 'pouf':
      put(P, 'cushion', soft(W, H, D, Math.min(W, D, H) * 0.42, 6), cx, H / 2, cz);
      put(P, 'cushion', ring(r * 0.82, 9, 40), cx, H * 0.5, cz);
      return;
    case 'drum':
      P.lathe('frame', [[r * 0.7, 0], [r * 0.82, H * 0.04], [r * 0.6, H * 0.5], [r * 0.86, H * 0.94], [r, H * 0.97], [r * 0.96, H], [0, H]], cx, 0, cz);
      return;
    case 'bar': {
      const seat = H - 60;
      softAt(P, 'cushion', 15, W - 15, seat, H, 40, D - 10, 28);
      put(P, 'cushion', soft(W - 50, 150, 40, 18), cx, H + 110, 42, 0, -8);
      legs4(P, 'frame', 10, W - 10, 30, D, seat + 10, 11, 40, { taper: 0.8, splay: 5 });
      for (const z of [80]) P.cyl('frame', 'x', [cx, H + 40, z - 20], 9, W - 110, 8);
      P.cyl('frame', 'x', [cx, 260, D - 55], 9, W - 60, 8);
      P.cyl('frame', 'z', [48, 300, cz + 10], 9, D - 110, 8);
      P.cyl('frame', 'z', [W - 48, 300, cz + 10], 9, D - 110, 8);
      return;
    }
    case 'saddle':
      put(P, 'cushion', soft(W - 10, 60, D - 10, 26, 4), cx, H - 30, cz);
      legs4(P, 'frame', 0, W, 0, D, H - 45, 17, 55, { taper: 0.6, splay: 8 });
      return;
    default:
      put(P, 'cushion', post(r, r - 6, 42, 36), cx, H - 21, cz);
      tripod(H - 35, 17, 11);
  }
}

// ---------------------------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------------------------

function tableTop(P: Parts, slotName: string, shape: string, W: number, D: number, y0: number, t: number, seed: string, cx = W / 2, cz = D / 2) {
  if (shape === 'rect') { put(P, slotName, soft(W, t, D, Math.min(8, t / 2 - 0.5), 2), cx, y0 + t / 2, cz); return; }
  const power = shape === 'boat' ? 4.5 : shape === 'pebble' ? 2.5 : 2;
  slab(P, slotName, ovalShape(W, D, power, shape === 'pebble' ? 0.07 : 0, hashNum(seed)), cx, cz, y0, t, Math.min(5, t / 3));
}
const hashNum = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973; return h + 1; };

/** A drum with vertical flutes (reeds) round it. */
function flutedDrum(P: Parts, slotName: string, cx: number, cz: number, r: number, y0: number, h: number) {
  put(P, slotName, post(r - 8, r - 8, h, 40), cx, y0 + h / 2, cz);
  const n = Math.max(18, Math.round((2 * Math.PI * r) / 34));
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    put(P, slotName, post(15, 15, h, 8), cx + Math.cos(a) * (r - 10), y0 + h / 2, cz + Math.sin(a) * (r - 10));
  }
}

function coffeeTable(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const shape = param<string>(b, 'shape');
  const base = param<string>(b, 'base');
  const t = clamp(param<number>(b, 'topThickness'), 8, H - 20);
  const one = (w: number, d: number, h: number, cx: number, cz: number, sh: string, seed: string) => {
    if (base === 'block') {
      if (sh === 'rect') put(P, 'top', soft(w, h, d, 18), cx, h / 2, cz);
      else slab(P, 'top', ovalShape(w, d, sh === 'pebble' ? 2.5 : 2, sh === 'pebble' ? 0.07 : 0, hashNum(seed)), cx, cz, 0, h, 14);
      return;
    }
    tableTop(P, 'top', sh, w, d, h - t, t, seed, cx, cz);
    const round = sh !== 'rect';
    if (base === 'slab' && !round) {
      for (const x of [cx - w / 2 + 35, cx + w / 2 - 35]) put(P, 'frame', soft(70, h - t, d - 30, 5, 2), x, (h - t) / 2, cz);
    } else if (base === 'drum' || (base === 'slab' && round)) {
      put(P, 'frame', post(Math.min(w, d) * 0.3, Math.min(w, d) * 0.26, h - t, 40), cx, (h - t) / 2, cz);
    } else if (round) {
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3 + 0.4;
        leg(P, 'frame', cx + Math.cos(a) * w * 0.3, cz + Math.sin(a) * d * 0.3, h - t + 4, 16, { taper: 0.7, splayX: Math.cos(a) * 8, splayZ: Math.sin(a) * 8 });
      }
    } else {
      legs4(P, 'frame', cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, h - t + 4, 18, 55, { taper: 0.75, square: true });
    }
  };
  if (shape === 'nest') {
    const big = Math.min(W * 0.66, D);
    const small = Math.min(W * 0.5, D * 0.8);
    one(big, big, H, big / 2, D - big / 2, 'round', b.id);
    one(small, small, H * 0.78, W - small / 2, small / 2, 'round', b.id + 's');
    return;
  }
  one(W, D, H, W / 2, D / 2, shape, b.id);
}

function sideTable(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const cx = W / 2, cz = D / 2, r = Math.min(W, D) / 2;
  switch (style) {
    case 'square':
      put(P, 'top', soft(W, 26, D, 6, 2), cx, H - 13, cz);
      legs4(P, 'frame', 0, W, 0, D, H - 22, 11, 30, { square: true, taper: 1 });
      P.box('frame', 30, W - 30, H * 0.28, H * 0.28 + 14, 30, D - 30);
      return;
    case 'drum':
      P.lathe('top', [[r * 0.9, 0], [r, 12], [r, H - 12], [r * 0.96, H], [0, H]], cx, 0, cz, W / (2 * r), D / (2 * r));
      return;
    case 'cube':
      put(P, 'top', soft(W, H, D, 10, 2), cx, H / 2, cz);
      return;
    case 'stump': {
      const rr = rng(b.id);
      const pts: [number, number][] = [[r * 0.86, 0]];
      for (let i = 1; i <= 6; i++) pts.push([r * (0.84 + rr() * 0.14), (H * i) / 6 - (i === 6 ? 6 : 0)]);
      pts.push([r * 0.9, H], [0, H]);
      P.lathe('top', pts, cx, 0, cz, 1, 1, 22);
      return;
    }
    case 'nightstand': {
      const legH = Math.min(150, H * 0.3);
      P.rbox('top', 0, W, legH, H, 0, D - 20, 6);
      P.rbox('frame', 3, W - 3, legH + 3 + (H - legH) * 0.45, H - 3, D - 20, D, 3);
      P.rbox('frame', 3, W - 3, legH + 3, legH + (H - legH) * 0.45 - 3, D - 20, D, 3);
      for (const y of [legH + (H - legH) * 0.72, legH + (H - legH) * 0.22]) put(P, 'top', ball(11), cx, y, D + 8);
      legs4(P, 'frame', 0, W, 0, D - 20, legH + 6, 15, 45, { taper: 0.55, splay: 5 });
      return;
    }
    default: {
      slab(P, 'top', ovalShape(W, D), cx, cz, H - 22, 22, 5);
      put(P, 'frame', post(13, 13, H - 34, 14), cx, 12 + (H - 34) / 2, cz);
      put(P, 'frame', post(r * 0.62, r * 0.58, 14, 36), cx, 7, cz);
    }
  }
}

function diningTable(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const shape = param<string>(b, 'shape');
  const base = param<string>(b, 'base');
  const t = clamp(param<number>(b, 'topThickness'), 10, 120);
  const round = shape === 'round' || shape === 'oval';
  tableTop(P, 'top', shape, W, D, H - t, t, b.id);
  const h = H - t;
  const cz = D / 2;
  const spots = W > 1900 && base !== 'legs' ? [W * 0.27, W * 0.73] : [W / 2];
  switch (base) {
    case 'pedestal':
      for (const x of spots) {
        const r = Math.min(D, W / spots.length) * 0.3;
        P.lathe('frame', [[r, 0], [r, 18], [r * 0.42, 60], [r * 0.2, h * 0.3], [r * 0.18, h * 0.8], [r * 0.5, h - 12], [r * 0.5, h], [0, h]], x, 0, cz);
      }
      break;
    case 'drum':
      for (const x of spots) flutedDrum(P, 'frame', x, cz, Math.min(D * 0.3, (W / spots.length) * 0.24), 0, h);
      break;
    case 'slab':
      for (const x of [W * 0.14, W * 0.86]) put(P, 'frame', soft(70, h, D * 0.72, 6, 2), x, h / 2, cz);
      break;
    case 'trestle':
      for (const x of [W * 0.2, W * 0.8]) {
        leg(P, 'frame', x, cz - 60, h, 30, { square: true, taper: 0.9, splayZ: -14 });
        leg(P, 'frame', x, cz + 60, h, 30, { square: true, taper: 0.9, splayZ: 14 });
        P.box('frame', x - 30, x + 30, h - 60, h, D * 0.18, D * 0.82);
      }
      P.box('frame', W * 0.2, W * 0.8, h * 0.42, h * 0.42 + 70, cz - 20, cz + 20);
      break;
    default: {
      const inset = round ? Math.min(W, D) * 0.22 : 85;
      legs4(P, 'frame', 0, W, 0, D, h + 4, 30, inset, { square: !round, taper: 0.55, splay: round ? 6 : 0 });
      if (!round) {
        for (const z of [inset + 12, D - inset - 12]) P.box('frame', inset, W - inset, h - 85, h, z - 11, z + 11);
        for (const x of [inset + 12, W - inset - 12]) P.box('frame', x - 11, x + 11, h - 85, h, inset, D - inset);
      }
    }
  }
}

function consoleTable(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  switch (style) {
    case 'slab':
      P.rbox('top', 0, W, H - 50, H, 0, D, 5);
      for (const x of [25, W - 25]) P.rbox('top', x - 25, x + 25, 0, H - 50, 0, D, 4);
      return;
    case 'drawers': {
      P.rbox('top', 0, W, H - 26, H, 0, D, 5);
      P.box('frame', 15, W - 15, H - 190, H - 26, 15, D - 22);
      const n = Math.max(2, Math.round(W / 480));
      splitLeaves(18, W - 18, 9999, n).forEach(([a, c]) => {
        P.rbox('top', a + 2, c - 2, H - 186, H - 30, D - 22, D - 4, 3);
        put(P, 'frame', ball(10), (a + c) / 2, H - 108, D + 4);
      });
      legs4(P, 'frame', 0, W, 0, D, H - 180, 18, 45, { taper: 0.5, splay: 4 });
      return;
    }
    case 'arch': {
      // A solid block with two arches cut through it.
      const s = new THREE.Shape();
      s.moveTo(0, 0); s.lineTo(W, 0); s.lineTo(W, H); s.lineTo(0, H); s.closePath();
      const n = W > 1500 ? 3 : 2;
      const pier = 90;
      const aw = (W - pier * (n + 1)) / n;
      for (let i = 0; i < n; i++) {
        const x0 = pier + i * (aw + pier);
        const hole = new THREE.Path();
        const spring = Math.max(60, H - 110 - aw / 2);
        hole.moveTo(x0, 0); hole.lineTo(x0, spring);
        hole.absarc(x0 + aw / 2, spring, aw / 2, Math.PI, 0, true);
        hole.lineTo(x0 + aw, 0); hole.closePath();
        s.holes.push(hole);
      }
      const g = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false, curveSegments: 20 });
      g.scale(0.001, 0.001, 0.001);
      P.add('top', g);
      return;
    }
    default:
      P.rbox('top', 0, W, H - 30, H, 0, D, 5);
      legs4(P, 'frame', 0, W, 0, D, H - 28, 11, 22, { square: true, taper: 1 });
      P.box('frame', 22, W - 22, 120, 134, D / 2 - 8, D / 2 + 8);
      for (const x of [22, W - 22]) P.box('frame', x - 8, x + 8, 120, 134, 22, D - 22);
  }
}

// ---------------------------------------------------------------------------------------------
// Beds
// ---------------------------------------------------------------------------------------------

function bed(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const mT = clamp(param<number>(b, 'mattressHeight'), 200, Math.max(220, H - 100));
  const nPillows = Math.round(param<number>(b, 'pillows'));
  const hb = style === 'platform' ? 60 : style === 'upholstered' || style === 'wing' ? 110 : 45;
  const mattress = 240;
  const railTop = mT - mattress + 60;
  let mx0 = 35, mx1 = W - 35;
  const soft3 = style === 'upholstered' || style === 'wing';

  if (style === 'platform') {
    // A low timber deck wider than the mattress on both sides.
    const deckTop = mT - mattress;
    P.rbox('frame', 0, W, Math.max(20, deckTop - 120), deckTop, 0, D, 6);
    P.box('frame', 80, W - 80, 0, Math.max(20, deckTop - 120), 80, D - 80);
    P.rbox('frame', 0, W, deckTop, Math.min(H, deckTop + 420), 0, hb, 5);
    const ledge = clamp(W * 0.1, 120, 260);
    mx0 = ledge; mx1 = W - ledge;
  } else {
    const slotName = soft3 ? 'cushion' : 'frame';
    const legH = Math.min(110, railTop - 80);
    softAt(P, slotName, 0, W, legH, railTop, hb - 20, D, soft3 ? 30 : 8);
    for (const x of [70, W - 70]) for (const z of [hb + 60, D - 70]) leg(P, 'frame', x, z, legH + 10, 26, { taper: 0.6, square: !soft3 });
    // Headboard.
    if (style === 'slat') {
      P.rbox('frame', 0, W, H - 70, H, 0, hb, 6);
      for (const x of [25, W - 25]) P.box('frame', x - 25, x + 25, 0, H - 70, 0, hb);
      const n = Math.max(5, Math.round(W / 110));
      for (let i = 0; i < n; i++) P.box('frame', 70 + (i * (W - 140 - 34)) / (n - 1), 70 + (i * (W - 140 - 34)) / (n - 1) + 34, railTop, H - 70, 12, 30);
    } else if (soft3) {
      softAt(P, 'cushion', 0, W, legH, H, 0, hb, 45);
      // Vertical channels in the headboard.
      const n = Math.max(3, Math.round(W / 300));
      for (let i = 0; i < n; i++) softAt(P, 'cushion', 12 + (i * (W - 24)) / n, 12 + ((i + 1) * (W - 24)) / n - 6, mT - 40, H - 18, hb - 40, hb + 22, 34);
      if (style === 'wing') for (const x of [0, W - 80]) softAt(P, 'cushion', x, x + 80, legH, H, 0, 380, 36);
    } else {
      P.rbox('frame', 0, W, 0, H, 0, hb, 6);
    }
  }

  // Mattress, duvet, pillows, throw.
  const z0 = hb + 8;
  softAt(P, 'bedding', mx0, mx1, mT - mattress, mT, z0, D - 30, 55);
  if (param<boolean>(b, 'duvet')) {
    softAt(P, 'bedding', mx0 - 22, mx1 + 22, mT - 150, mT + 50, z0 + 560, D - 8, 48);
    softAt(P, 'bedding', mx0 - 22, mx1 + 22, mT + 10, mT + 82, z0 + 470, z0 + 700, 34);
  }
  const mw = mx1 - mx0;
  const perRow = mw < 1250 ? 1 : 2;
  const pw = Math.min(740, mw / perRow - 40);
  const r = rng(b.id);
  let placed = 0;
  for (let row = 0; placed < Math.min(nPillows, perRow * 2); row++) {
    for (let i = 0; i < perRow && placed < nPillows; i++, placed++) {
      const x = mx0 + (mw * (i + 0.5)) / perRow;
      cushion(P, 'pillow', x, mT - 10 + row * 5, z0 + 105 + row * 190, pw, 430 - row * 30, 170, row === 0 ? 20 : 42, (r() - 0.5) * 6);
    }
  }
  for (let i = 0; placed < nPillows; i++, placed++) {
    cushion(P, 'accent', mx0 + mw * (i % 2 === 0 ? 0.36 : 0.64), mT - 5, z0 + 470 + i * 20, 380, 380, 130, 50, (r() - 0.5) * 20);
  }
  if (param<boolean>(b, 'throw')) softAt(P, 'accent', mx0 - 36, mx1 + 36, mT - 190, mT + 66, D - 560, D - 190, 40);
}

// ---------------------------------------------------------------------------------------------
// Storage and display
// ---------------------------------------------------------------------------------------------

function sideboard(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const fronts = param<string>(b, 'fronts');
  const legStyle = param<string>(b, 'legs');
  const legH = legStyle === 'float' ? 0 : legStyle === 'plinth' ? 60 : legStyle === 'metal' ? 180 : Math.min(160, H * 0.22);
  const topT = 22, ft = 20;
  if (legStyle === 'plinth') P.box('carcass', 30, W - 30, 0, legH, 30, D - 50);
  else if (legStyle === 'metal') {
    for (const x of [60, W - 60]) {
      P.box('frame', x - 10, x + 10, 0, legH, 40, 60); P.box('frame', x - 10, x + 10, 0, legH, D - 60, D - 40);
      P.box('frame', x - 10, x + 10, 0, 20, 40, D - 40);
    }
  } else if (legStyle === 'legs') legs4(P, 'frame', 0, W, 0, D, legH + 8, 20, 70, { taper: 0.5, splay: 6 });
  P.box('carcass', 0, W, legH, H - topT, 0, D - ft - 2);
  P.rbox('top', -4, W + 4, H - topT, H, -2, D + 4, 5);
  const count = Math.round(param<number>(b, 'leaves'));
  const leaves = splitLeaves(2, W - 2, 520, count);
  const y0 = legH + 3, y1 = H - topT - 3, z = D - ft;
  leaves.forEach(([a, c], i) => {
    const x0 = a + 1.5, x1 = c - 1.5;
    if (fronts === 'drawers') {
      for (let k = 0; k < 3; k++) {
        const d0 = y0 + (k * (y1 - y0)) / 3 + 1.5, d1 = y0 + ((k + 1) * (y1 - y0)) / 3 - 1.5;
        P.rbox('front', x0, x1, d0, d1, z, D, 3);
        put(P, 'frame', block(Math.min(160, x1 - x0 - 40), 10, 14), (x0 + x1) / 2, d1 - 28, D + 6);
      }
      return;
    }
    if (fronts === 'cane') {
      const bd = 48;
      P.box('carcass', x0, x1, y0, y0 + bd, z, D); P.box('carcass', x0, x1, y1 - bd, y1, z, D);
      P.box('carcass', x0, x0 + bd, y0 + bd, y1 - bd, z, D); P.box('carcass', x1 - bd, x1, y0 + bd, y1 - bd, z, D);
      P.box('front', x0 + bd, x1 - bd, y0 + bd, y1 - bd, z + 6, D - 8);
    } else if (fronts === 'slatted') {
      P.box('front', x0, x1, y0, y1, z, D - 12);
      const n = Math.max(3, Math.floor((x1 - x0) / 44));
      for (let k = 0; k < n; k++) P.box('front', x0 + ((k + 0.2) * (x1 - x0)) / n, x0 + ((k + 0.8) * (x1 - x0)) / n, y0, y1, D - 12, D);
    } else if (fronts === 'fluted') {
      P.box('front', x0, x1, y0, y1, z, D - 9);
      const n = Math.max(4, Math.floor((x1 - x0) / 20));
      for (let k = 0; k < n; k++) put(P, 'front', post(9.6, 9.6, y1 - y0, 8), x0 + ((k + 0.5) * (x1 - x0)) / n, (y0 + y1) / 2, D - 9);
    } else {
      P.rbox('front', x0, x1, y0, y1, z, D, 3);
    }
    if (fronts !== 'fluted') {
      const right = i % 2 === 0 && leaves.length > 1;
      put(P, 'frame', post(9, 12, 22, 14).rotateX(Math.PI / 2), right ? x1 - 34 : x0 + 34, y1 - 90, D + 9);
    }
  });
}

/** A row of books standing in [x0, x1] on a shelf at y, up to `maxH` tall. Returns how far it got. */
function bookRow(P: Parts, r: () => number, x0: number, x1: number, y: number, zBack: number, maxH: number, depth: number) {
  let x = x0;
  while (x < x1 - 20) {
    const w = 20 + r() * 28;
    if (x + w > x1) break;
    const h = maxH * (0.62 + r() * 0.36);
    const d = depth * (0.72 + r() * 0.26);
    const leanLast = x + w + 60 > x1 && r() > 0.5;
    const g = block(w - 1.5, h, d);
    put(P, `book${1 + Math.floor(r() * 4)}`, g, x + w / 2 + (leanLast ? h * 0.07 : 0), y + h / 2, zBack + d / 2 + 6, 0, 0, leanLast ? -8 : 0);
    x += w;
  }
  return x;
}

/** One small object (vase, bowl or box) standing at (x, y, z). */
function shelfObject(P: Parts, r: () => number, x: number, y: number, z: number, maxH: number, maxW: number) {
  const k = r();
  const h = Math.min(maxH * (0.45 + r() * 0.4), 320);
  const w = Math.min(maxW, 60 + r() * 90);
  if (k < 0.4) P.lathe('pot', [[w * 0.28, 0], [w * 0.5, h * 0.3], [w * 0.42, h * 0.62], [w * 0.2, h * 0.82], [w * 0.26, h], [w * 0.2, h]], x, y, z, 1, 1, 24);
  else if (k < 0.65) P.lathe('pot', [[w * 0.3, 0], [w * 0.7, h * 0.22], [w * 0.74, h * 0.3], [w * 0.66, h * 0.3], [w * 0.28, h * 0.06]], x, y, z, 1, 1, 24);
  else if (k < 0.85) put(P, 'pot', ball(w * 0.42), x, y + w * 0.42, z);
  else { put(P, 'book2', block(w * 1.5, 26, w * 1.1), x, y + 13, z); put(P, 'book4', block(w * 1.3, 22, w), x, y + 37, z, 8); put(P, 'pot', ball(w * 0.3, w * 0.24, w * 0.3), x, y + 48 + w * 0.24, z); }
}

function fillCompartment(P: Parts, r: () => number, fill: string, x0: number, x1: number, y: number, zBack: number, h: number, depth: number) {
  if (fill === 'empty' || x1 - x0 < 120 || h < 110) return;
  const k = r();
  const zc = zBack + depth * 0.5;
  if (fill === 'objects') {
    if (k < 0.7) shelfObject(P, r, lerp(x0 + 90, x1 - 90, r()), y, zc, h, 180);
    return;
  }
  if (fill === 'books' || k < 0.55) {
    const end = fill === 'books' ? x1 - 10 : lerp(x0 + 160, x1 - 10, 0.35 + r() * 0.5);
    const got = bookRow(P, r, x0 + 10, end, y, zBack, Math.min(h - 25, 300), depth - 30);
    if (fill !== 'books' && x1 - got > 170 && r() > 0.4) shelfObject(P, r, got + (x1 - got) / 2, y, zc, h, 150);
  } else if (k < 0.85) {
    // A horizontal stack with something on it, and an object beside it.
    let top = y;
    const n = 2 + Math.floor(r() * 3);
    const cx = lerp(x0 + 150, x1 - 150, r());
    for (let i = 0; i < n; i++) { const t = 22 + r() * 22; put(P, `book${1 + Math.floor(r() * 4)}`, block(210 + r() * 40, t, Math.min(depth - 40, 170 + r() * 40)), cx, top + t / 2, zc, (r() - 0.5) * 16); top += t; }
    if (h - (top - y) > 90) shelfObject(P, r, cx, top, zc, h - (top - y), 110);
  } else shelfObject(P, r, (x0 + x1) / 2, y, zc, h, 200);
}

function bookshelf(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const shelves = Math.max(1, Math.round(param<number>(b, 'shelves')));
  const bays = Math.round(param<number>(b, 'bays')) || Math.max(1, Math.ceil(W / 950));
  const ladder = param<string>(b, 'frame') === 'ladder';
  const fill = param<string>(b, 'fill');
  const led = param<boolean>(b, 'led');
  const t = ladder ? 32 : 24;
  const r = rng(b.id);
  const x0 = ladder ? 0 : t, x1 = ladder ? W : W - t;
  const yBot = ladder ? 150 : 60;
  if (ladder) {
    for (const x of [14, W - 14]) for (const z of [14, D - 14]) P.box('frame', x - 13, x + 13, 0, H, z - 13, z + 13);
  } else {
    P.box('carcass', 0, t, 0, H, 0, D); P.box('carcass', W - t, W, 0, H, 0, D);
    P.box('carcass', t, W - t, H - t, H, 0, D); P.box('carcass', t, W - t, 0, yBot, 12, D - 12);
    if (param<boolean>(b, 'back')) P.box('carcass', t, W - t, yBot, H - t, 0, 8);
    for (let i = 1; i < bays; i++) P.box('carcass', t + (i * (W - 2 * t)) / bays - t / 2, t + (i * (W - 2 * t)) / bays + t / 2, yBot, H - t, 8, D - 6);
  }
  const usable = H - yBot - (ladder ? 40 : t);
  const pitch = usable / shelves;
  for (let k = 0; k < shelves; k++) {
    const y = yBot + k * pitch;
    if (ladder || k > 0) P.box('carcass', x0, x1, y - (ladder ? 0 : t), y + (ladder ? t : 0), ladder ? 0 : 8, D - (ladder ? 0 : 6));
    const top = y + (ladder ? t : 0);
    const clear = pitch - t;
    for (let i = 0; i < bays; i++) {
      const a = x0 + (i * (x1 - x0)) / bays + (ladder ? 40 : t / 2), c = x0 + ((i + 1) * (x1 - x0)) / bays - (ladder ? 40 : t / 2);
      fillCompartment(P, r, fill, a, c, top, ladder ? 10 : 10, clear, D - 30);
      if (led && !ladder) P.box('led', a + 10, c - 10, top + clear - 7, top + clear - 2, 14, 24);
    }
  }
  if (ladder) P.box('carcass', 0, W, H - 40, H - 8, 0, D);
}

function displayCabinet(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const shelves = Math.max(1, Math.round(param<number>(b, 'shelves')));
  const doors = param<string>(b, 'doors');
  const baseH = clamp(param<number>(b, 'base'), 0, H - 400);
  const t = 22, legH = 110;
  const r = rng(b.id);
  legs4(P, 'frame', 0, W, 0, D, legH + 6, 16, 45, { taper: 0.6, square: true });
  P.box('carcass', 0, t, legH, H, 0, D - 4); P.box('carcass', W - t, W, legH, H, 0, D - 4);
  P.box('carcass', t, W - t, H - t, H, 0, D - 4); P.box('carcass', t, W - t, legH, legH + t, 0, D - 4);
  P.box('carcass', t, W - t, legH + t, H - t, 0, 8);
  const y0 = legH + t + baseH;
  if (baseH > 0) {
    P.box('carcass', t, W - t, y0 - t, y0, 8, D - 4);
    splitLeaves(2, W - 2, 9999, 2).forEach(([a, c], i) => { P.rbox('carcass', a + 1.5, c - 1.5, legH + 2, y0 - 2, D - 22, D - 2, 3); put(P, 'frame', ball(9), i === 0 ? c - 30 : a + 30, y0 - 70, D + 5); });
  }
  const pitch = (H - t - y0) / shelves;
  for (let k = 0; k < shelves; k++) {
    const y = y0 + k * pitch;
    if (k > 0) P.box('glass', t, W - t, y - 8, y, 12, D - 30);
    fillCompartment(P, r, 'objects', t + 10, W / 2, y, 14, pitch - 10, D - 60);
    fillCompartment(P, r, 'objects', W / 2, W - t - 10, y, 14, pitch - 10, D - 60);
  }
  if (param<boolean>(b, 'led')) for (const x of [t + 6, W - t - 12]) P.box('led', x, x + 6, y0 + 20, H - t - 20, D - 40, D - 34);
  if (doors !== 'open') {
    splitLeaves(2, W - 2, 9999, 2).forEach(([a, c], i) => {
      const x0 = a + 1.5, x1 = c - 1.5, st = 26, za = D - 22, zb = D - 2;
      P.box('frame', x0, x0 + st, y0, H - 2, za, zb); P.box('frame', x1 - st, x1, y0, H - 2, za, zb);
      P.box('frame', x0 + st, x1 - st, y0, y0 + st, za, zb); P.box('frame', x0 + st, x1 - st, H - 2 - st, H - 2, za, zb);
      if (doors === 'fluted') {
        const n = Math.max(6, Math.floor((x1 - x0 - 2 * st) / 22));
        for (let k = 0; k < n; k++) put(P, 'glass', post(10, 10, H - 2 - y0 - 2 * st, 8), x0 + st + ((k + 0.5) * (x1 - x0 - 2 * st)) / n, (y0 + H) / 2, za + 10);
      } else P.box('glass', x0 + st, x1 - st, y0 + st, H - 2 - st, za + 7, za + 13);
      put(P, 'frame', block(8, 140, 16), i === 0 ? x1 - 12 : x0 + 12, y0 + (H - y0) * 0.45, zb + 8);
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Rugs and cushions
// ---------------------------------------------------------------------------------------------

function rug(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = Math.max(4, b.height);
  const shape = param<string>(b, 'shape');
  const border = param<boolean>(b, 'border');
  const fringe = param<boolean>(b, 'fringe') || shape === 'runner';
  const cx = W / 2, cz = D / 2;
  const outline = (w: number, d: number) => (shape === 'round' ? ovalShape(w, d) : shape === 'organic' ? ovalShape(w, d, 2.5, 0.09, hashNum(b.id)) : ovalShape(w, d, 40));
  const bw = Math.min(110, W * 0.06, D * 0.08);
  if (border) {
    slab(P, 'accent', outline(W, D), cx, cz, 0, H * 0.85, H * 0.3);
    slab(P, 'rug', outline(W - 2 * bw, D - 2 * bw), cx, cz, 0, H, H * 0.3);
  } else slab(P, 'rug', outline(W, D), cx, cz, 0, H, H * 0.35);
  if (fringe && shape !== 'round' && shape !== 'organic') {
    // Fringe on the two short ends.
    const alongX = W >= D;
    const n = Math.round((alongX ? D : W) / 26);
    for (const end of [0, 1]) {
      for (let i = 0; i < n; i++) {
        const p = ((i + 0.5) * (alongX ? D : W)) / n;
        if (alongX) P.box('accent', end ? W : -55, end ? W + 55 : 0, 0, 3, p - 5, p + 5);
        else P.box('accent', p - 5, p + 5, 0, 3, end ? D : -55, end ? D + 55 : 0);
      }
    }
  }
}

function looseCushion(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const shape = param<string>(b, 'shape');
  const tilt = param<number>(b, 'tilt');
  const a = (tilt * Math.PI) / 180;
  const cy = (D * Math.sin(a) + H * Math.cos(a)) / 2;
  let g: THREE.BufferGeometry;
  if (shape === 'round') g = ball(W / 2, H / 2, D / 2, 28);
  else if (shape === 'bolster') { g = post(H / 2, H / 2, W, 24); g.rotateZ(Math.PI / 2); }
  else g = soft(W, H, D, Math.min(H * 0.48, 70), 5);
  put(P, 'cushion', g, W / 2, shape === 'bolster' ? H / 2 : cy, D / 2, 0, tilt);
  if (shape === 'square' || shape === 'floor') put(P, 'cushion', ball(14, 6, 14), W / 2, shape === 'floor' ? H : cy + (H / 2) * Math.cos(a), D / 2 + (H / 2) * Math.sin(a));
}

export const FURNITURE_BUILDERS: Partial<Record<BuiltIn['kind'], (P: Parts, b: BuiltIn) => void>> = {
  sofa, armchair, 'dining-chair': diningChair, bench, stool,
  'coffee-table': coffeeTable, 'side-table': sideTable, 'dining-table': diningTable, 'console-table': consoleTable,
  bed, sideboard, bookshelf, 'display-cabinet': displayCabinet,
  rug, cushion: looseCushion,
};
