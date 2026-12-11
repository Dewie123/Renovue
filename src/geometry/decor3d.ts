// Lamps, fans, decor and plants in 3D (same local frame as carpentry, mm). Lamps are modelled
// with a `shade` slot: when the lamp is on, the builder gives that slot a glowing version of its
// material and the lighting code adds a real light at the bulb (model/furniture.ts lampLight).
import * as THREE from 'three/webgpu';
import type { BuiltIn } from '../model/types';
import { param } from '../model/builtins';
import type { Parts } from './builtins3d';
import { ball, block, Foliage, leg, ovalShape, post, put, ring, rng, slab, soft, stem, type V3 } from './furnitureKit';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------
// Lamps and fans
// ---------------------------------------------------------------------------------------------

/** An open shade as a thin shell: bottom radius r0, top radius r1, between y0 and y1. */
function shade(P: Parts, cx: number, cz: number, r0: number, r1: number, y0: number, y1: number, slotName = 'shade') {
  const t = 2.5;
  P.lathe(slotName, [[r0, 0], [r1, y1 - y0], [r1 - t, y1 - y0], [r0 - t, 0], [r0, 0]], cx, y0, cz, 1, 1, 40);
}

/** A paper lantern: a ribbed, slightly squashed globe. */
function lantern(P: Parts, cx: number, cy: number, cz: number, rx: number, ry: number) {
  put(P, 'shade', ball(rx, ry, rx, 28), cx, cy, cz);
  const n = Math.max(5, Math.round(ry / 22));
  for (let i = 1; i < n; i++) {
    const y = -ry + (2 * ry * i) / n;
    const rr = rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry)));
    if (rr > 12) put(P, 'shade', ring(rr + 1, 2.2, 32), cx, cy + y, cz);
  }
}

function tableLamp(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const kind = param<string>(b, 'shade');
  const base = param<string>(b, 'base');
  const cx = W / 2, cz = D / 2, r = Math.min(W, D) / 2;
  const shadeH = kind === 'globe' || kind === 'lantern' ? 0 : clamp(H * 0.4, 110, 300);
  const bodyTop = kind === 'globe' ? H - 2 * Math.min(r, H * 0.3) : kind === 'lantern' ? H * 0.22 : H - shadeH + 20;
  switch (base) {
    case 'stem':
      put(P, 'pot', post(r * 0.5, r * 0.46, 18, 28), cx, 9, cz);
      put(P, 'pot', post(8, 8, bodyTop, 12), cx, bodyTop / 2, cz);
      break;
    case 'block':
      put(P, 'pot', soft(r * 1.1, bodyTop, r * 1.1, 8), cx, bodyTop / 2, cz);
      break;
    case 'gourd': {
      const h = bodyTop;
      P.lathe('pot', [[r * 0.34, 0], [r * 0.6, h * 0.16], [r * 0.56, h * 0.34], [r * 0.3, h * 0.48], [r * 0.46, h * 0.64], [r * 0.4, h * 0.8], [r * 0.12, h * 0.94], [r * 0.1, h]], cx, 0, cz);
      break;
    }
    default: {
      const h = bodyTop;
      P.lathe('pot', [[r * 0.36, 0], [r * 0.62, h * 0.3], [r * 0.58, h * 0.55], [r * 0.24, h * 0.86], [r * 0.14, h * 0.92], [r * 0.12, h]], cx, 0, cz);
    }
  }
  switch (kind) {
    case 'globe': put(P, 'shade', ball(Math.min(r, H * 0.3)), cx, H - Math.min(r, H * 0.3), cz); break;
    case 'lantern': lantern(P, cx, bodyTop + (H - bodyTop) / 2, cz, r, (H - bodyTop) / 2); break;
    case 'dome': P.lathe('shade', [[r, 0], [r * 0.96, shadeH * 0.35], [r * 0.7, shadeH * 0.8], [r * 0.2, shadeH], [0, shadeH]], cx, H - shadeH, cz); put(P, 'bulb', ball(26), cx, H - shadeH + 30, cz); break;
    case 'mushroom': P.lathe('shade', [[r, 0], [r * 0.98, shadeH * 0.2], [r * 0.8, shadeH * 0.6], [r * 0.45, shadeH * 0.92], [0, shadeH]], cx, H - shadeH, cz); break;
    case 'cone': shade(P, cx, cz, r, r * 0.45, H - shadeH, H); break;
    default: shade(P, cx, cz, r, r * 0.86, H - shadeH, H);
  }
}

function floorLamp(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const cx = W / 2, cz = D / 2;
  const foot = (x: number, z: number, r = 150) => put(P, 'frame', post(r, r - 6, 22, 32), x, 11, z);
  switch (style) {
    case 'arc': {
      // A heavy base at one end, a long arc, and the shade hanging over the seat at the other.
      const bx = 170, sx = W - 190;
      put(P, 'frame', soft(300, 60, 300, 10), bx, 30, cz);
      P.tube('frame', [[bx, 60, cz], [bx, H * 0.55, cz], [bx + (sx - bx) * 0.25, H * 0.93, cz], [bx + (sx - bx) * 0.65, H - 12, cz], [sx, H * 0.88, cz]], 13, 48);
      P.lathe('shade', [[185, 0], [180, 50], [130, 130], [40, 170], [0, 172]], sx, H * 0.88 - 172, cz);
      put(P, 'bulb', ball(30), sx, H * 0.88 - 140, cz);
      return;
    }
    case 'tripod': {
      const top = H - 330;
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3 + 0.5;
        const fx = cx + Math.cos(a) * W * 0.42, fz = cz + Math.sin(a) * D * 0.42;
        P.tube('frame', [[fx, 0, fz], [cx + Math.cos(a) * 22, top, cz + Math.sin(a) * 22]], 14, 4, false);
      }
      put(P, 'frame', post(34, 34, 40, 16), cx, top, cz);
      shade(P, cx, cz, Math.min(W, D) * 0.4, Math.min(W, D) * 0.34, H - 300, H);
      return;
    }
    case 'column': {
      // A tall paper lantern in a light timber frame.
      const r = Math.min(W, D) / 2;
      put(P, 'frame', soft(2 * r, 30, 2 * r, 4), cx, 15, cz);
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) P.box('frame', cx + dx * (r - 9) - 9, cx + dx * (r - 9) + 9, 0, H, cz + dz * (r - 9) - 9, cz + dz * (r - 9) + 9);
      put(P, 'frame', soft(2 * r, 22, 2 * r, 4), cx, H - 11, cz);
      put(P, 'shade', block(2 * r - 26, H - 90, 2 * r - 26), cx, H / 2, cz);
      return;
    }
    case 'torchiere':
      foot(cx, cz, 140);
      put(P, 'frame', post(11, 9, H - 150, 12), cx, (H - 150) / 2 + 10, cz);
      P.lathe('shade', [[30, 0], [70, 40], [Math.min(W, D) / 2, 130], [Math.min(W, D) / 2 - 3, 130], [66, 44], [0, 12]], cx, H - 130, cz);
      return;
    case 'reading': {
      const bx = 130;
      foot(bx, cz, 125);
      put(P, 'frame', post(9, 9, H - 60, 12), bx, (H - 60) / 2 + 10, cz);
      P.tube('frame', [[bx, H - 60, cz], [bx + 40, H - 10, cz], [W - 150, H - 20, cz]], 8, 16);
      P.lathe('shade', [[78, 0], [70, 60], [30, 120], [0, 124]], W - 110, H - 150, cz);
      put(P, 'bulb', ball(22), W - 110, H - 120, cz);
      return;
    }
    default:
      foot(cx, cz);
      put(P, 'frame', post(10, 10, H - 320, 12), cx, (H - 320) / 2 + 20, cz);
      shade(P, cx, cz, Math.min(W, D) / 2, Math.min(W, D) * 0.44, H - 320, H);
  }
}

function pendantLamp(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const drop = Math.max(0, param<number>(b, 'drop'));
  const cx = W / 2, cz = D / 2, r = Math.min(W, D) / 2;
  const cord = (x: number, z: number, y0: number, len: number) => {
    if (len > 1) put(P, 'frame', post(2.2, 2.2, len, 6), x, y0 + len / 2, z);
  };
  const rose = (x: number, z: number) => put(P, 'frame', post(55, 50, 26, 24), x, H + drop - 13, z);
  rose(cx, cz);
  switch (style) {
    case 'lantern': cord(cx, cz, H, drop); lantern(P, cx, H / 2, cz, r, H / 2); break;
    case 'globe': cord(cx, cz, H, drop); put(P, 'shade', ball(r, H / 2, r, 28), cx, H / 2, cz); put(P, 'frame', post(r * 0.3, r * 0.3, 30, 16), cx, H - 5, cz); break;
    case 'dome': cord(cx, cz, H, drop); P.lathe('shade', [[r, 0], [r * 0.97, H * 0.3], [r * 0.72, H * 0.75], [r * 0.2, H], [0, H]], cx, 0, cz); put(P, 'bulb', ball(28), cx, H * 0.35, cz); break;
    case 'cone': cord(cx, cz, H, drop); P.lathe('shade', [[r, 0], [r * 0.7, H * 0.5], [r * 0.25, H * 0.92], [r * 0.16, H], [r * 0.14, H], [r * 0.22, H * 0.9], [r * 0.68, H * 0.48], [r - 4, 0]], cx, 0, cz); put(P, 'bulb', ball(30), cx, H * 0.45, cz); break;
    case 'disc': {
      cord(cx, cz, H, drop);
      const n = 3;
      for (let i = 0; i < n; i++) slab(P, 'shade', ovalShape(2 * r * (1 - i * 0.16), 2 * r * (1 - i * 0.16)), cx, cz, (i * H) / n, Math.max(8, H / n - 34), 4);
      put(P, 'frame', post(9, 9, H, 10), cx, H / 2, cz);
      break;
    }
    case 'linear': {
      // A bar hung from two cords, with a line of glowing globes or a diffuser under it.
      const bar = Math.min(40, H * 0.35);
      P.rbox('frame', 0, W, H - bar, H, cz - Math.max(14, D * 0.2), cz + Math.max(14, D * 0.2), 8);
      for (const x of [W * 0.2, W * 0.8]) cord(x, cz, H, drop);
      const n = Math.max(3, Math.round(W / 220));
      const gr = Math.min((H - bar) / 2, W / n / 2 - 8, D / 2);
      for (let i = 0; i < n; i++) put(P, 'shade', ball(gr), ((i + 0.5) * W) / n, H - bar - gr + 4, cz);
      break;
    }
    case 'cluster': {
      // Globes at different heights from one rose.
      const rr = rng(b.id);
      const n = W > 600 ? 7 : 5;
      const gr = clamp(r * 0.3, 45, 110);
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n + rr();
        const rad = i === 0 ? 0 : (r - gr) * (0.55 + rr() * 0.45);
        const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
        const y = gr + rr() * (H - 2 * gr);
        put(P, 'shade', ball(gr * (0.8 + rr() * 0.3)), x, y, z);
        put(P, 'frame', post(gr * 0.3, gr * 0.3, 26, 12), x, y + gr * 0.9, z);
        P.tube('frame', [[x, y + gr, z], [lerp(x, cx, 0.4), H + drop * 0.5, lerp(z, cz, 0.4)], [cx, H + drop - 20, cz]], 2.2, 10);
      }
      break;
    }
    default: cord(cx, cz, H, drop); shade(P, cx, cz, r, r * 0.94, 0, H); put(P, 'shade', post(r - 4, r - 4, 3, 32), cx, 6, cz);
  }
}

function wallLight(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const cx = W / 2;
  switch (style) {
    case 'globe': {
      const r = Math.min(W, H) / 2;
      put(P, 'frame', post(r * 0.75, r * 0.75, 14, 28).rotateX(Math.PI / 2), cx, H / 2, 7);
      put(P, 'frame', post(12, 12, D - r, 10).rotateX(Math.PI / 2), cx, H / 2, (D - r) / 2);
      put(P, 'shade', ball(r * 0.82), cx, H / 2, D - r * 0.82);
      return;
    }
    case 'arm':
      put(P, 'frame', post(45, 45, 14, 24).rotateX(Math.PI / 2), cx, H * 0.3, 7);
      P.tube('frame', [[cx, H * 0.3, 10], [cx, H * 0.34, D * 0.5], [cx, H * 0.45, D - W / 2]], 7, 12);
      P.lathe('shade', [[W / 2, 0], [W * 0.36, H * 0.5], [W * 0.36 - 2.5, H * 0.5], [W / 2 - 2.5, 0], [W / 2, 0]], cx, H * 0.48, D - W / 2);
      return;
    case 'picture':
      put(P, 'frame', soft(60, 26, 12, 4), cx, H - 13, 6);
      P.tube('frame', [[cx, H - 13, 10], [cx, H - 6, D * 0.6], [cx, H * 0.45, D - 18]], 6, 12);
      P.cyl('shade', 'x', [cx, H * 0.4, D - 18], 16, W, 14);
      return;
    case 'halfmoon':
      // A plaster bowl against the wall that throws its light up.
      P.lathe('shade', [[0, 0], [W * 0.3, H * 0.25], [W / 2, H * 0.9], [W / 2, H], [W / 2 - 14, H], [W * 0.26, H * 0.34], [0, H * 0.14]], cx, 0, 0, 1, (2 * D) / W, 32);
      return;
    default:
      put(P, 'frame', soft(W * 0.7, H * 0.5, 16, 4), cx, H / 2, 8);
      put(P, 'frame', block(24, 24, D - W / 2), cx, H / 2, (D - W / 2) / 2);
      put(P, 'frame', post(W / 2, W / 2, H * 0.7, 24), cx, H / 2, D - W / 2);
      put(P, 'shade', post(W / 2 - 6, W / 2 - 6, 5, 20), cx, H * 0.86, D - W / 2);
      put(P, 'shade', post(W / 2 - 6, W / 2 - 6, 5, 20), cx, H * 0.14, D - W / 2);
  }
}

function ceilingFan(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const n = clamp(Math.round(param<number>(b, 'blades')), 2, 6);
  const cx = W / 2, cz = D / 2, R = Math.min(W, D) / 2;
  const motorY = 120;
  put(P, 'frame', post(60, 52, 30, 24), cx, H - 15, cz);
  put(P, 'frame', post(13, 13, H - motorY - 60, 10), cx, (H + motorY + 60) / 2 - 15, cz);
  P.lathe('frame', [[30, 0], [95, 18], [105, 50], [80, 80], [30, 92], [0, 92]], cx, motorY - 30, cz);
  for (let i = 0; i < n; i++) {
    const deg = (i * 360) / n + 20;
    const a = (deg * Math.PI) / 180;
    const len = R - 110;
    const g = soft(len, 9, clamp(R * 0.2, 90, 150), 4, 2);
    // Each blade is pitched a little, as a real one is.
    g.rotateX(0.2);
    g.translate((110 + len / 2) * 0.001, 0, 0);
    put(P, 'top', g, cx, motorY + 18, cz, -deg);
    put(P, 'frame', block(70, 8, 46), cx + Math.cos(a) * 110, motorY + 16, cz + Math.sin(a) * 110, -deg);
  }
  if (param<boolean>(b, 'light')) P.lathe('shade', [[0, 0], [70, 8], [92, 36], [88, 40]], cx, motorY - 68, cz);
}

// ---------------------------------------------------------------------------------------------
// Decor
// ---------------------------------------------------------------------------------------------

function vesselProfile(shape: string, r: number, h: number): [number, number][] {
  switch (shape) {
    case 'urn': return [[r * 0.45, 0], [r * 0.85, h * 0.2], [r, h * 0.45], [r * 0.8, h * 0.72], [r * 0.5, h * 0.86], [r * 0.62, h], [r * 0.54, h], [r * 0.42, h * 0.87]];
    case 'cylinder': return [[r * 0.92, 0], [r, h * 0.03], [r, h], [r * 0.9, h], [r * 0.9, h * 0.06]];
    case 'moon': return [[r * 0.4, 0], [r * 0.8, h * 0.14], [r, h * 0.42], [r * 0.96, h * 0.62], [r * 0.66, h * 0.88], [r * 0.4, h * 0.95], [r * 0.42, h], [r * 0.34, h]];
    case 'bowl': return [[r * 0.36, 0], [r * 0.42, h * 0.1], [r * 0.86, h * 0.7], [r, h], [r * 0.94, h], [r * 0.8, h * 0.74], [r * 0.34, h * 0.22], [0, h * 0.18]];
    case 'amphora': return [[r * 0.34, 0], [r * 0.5, h * 0.05], [r * 0.95, h * 0.36], [r, h * 0.5], [r * 0.78, h * 0.7], [r * 0.36, h * 0.84], [r * 0.3, h * 0.92], [r * 0.46, h], [r * 0.38, h]];
    default: return [[r * 0.55, 0], [r * 0.95, h * 0.12], [r, h * 0.36], [r * 0.7, h * 0.6], [r * 0.3, h * 0.74], [r * 0.26, h * 0.94], [r * 0.34, h], [r * 0.26, h]];
  }
}

/** Stems standing in a vessel whose mouth is at (cx, top, cz). `spread` and `tall` are in mm. */
function stemsIn(P: Parts, b: BuiltIn, kind: string, cx: number, top: number, cz: number, spread: number, tall: number) {
  if (kind === 'none') return;
  const r = rng(b.id + kind);
  const F = new Foliage();
  const n = kind === 'branch' ? 4 : kind === 'pampas' ? 7 : kind === 'flowers' ? 9 : 6;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const lean = (0.25 + r() * 0.75) * spread;
    const h = tall * (0.65 + r() * 0.35);
    const tip: V3 = [cx + Math.cos(a) * lean, top + h, cz + Math.sin(a) * lean];
    const mid: V3 = [cx + Math.cos(a) * lean * 0.35 + (r() - 0.5) * 20, top + h * 0.5, cz + Math.sin(a) * lean * 0.35 + (r() - 0.5) * 20];
    stem(P, 'trunk', [[cx, top - 40, cz], mid, tip], kind === 'branch' ? 5 : 2.4, 1.2);
    if (kind === 'branch') {
      // Bare twigs.
      for (let k = 0; k < 4; k++) {
        const t = 0.4 + r() * 0.55;
        const p: V3 = [lerp(mid[0], tip[0], t), lerp(mid[1], tip[1], t), lerp(mid[2], tip[2], t)];
        const q: V3 = [p[0] + (r() - 0.5) * 150, p[1] + 40 + r() * 110, p[2] + (r() - 0.5) * 150];
        stem(P, 'trunk', [p, q], 2.4, 0.8);
      }
    } else if (kind === 'pampas') {
      // A soft plume at the top of each stem.
      for (let k = 0; k < 10; k++) {
        const t = k / 10;
        const p: V3 = [lerp(mid[0], tip[0], 0.55 + t * 0.45), lerp(mid[1], tip[1], 0.55 + t * 0.45), lerp(mid[2], tip[2], 0.55 + t * 0.45)];
        const ang = r() * TAU;
        F.leaf(p, [Math.cos(ang) * 0.5, 0.9, Math.sin(ang) * 0.5], 90 + r() * 60, 26, { droop: 0.3, up: [Math.sin(ang), 0.2, -Math.cos(ang)] });
      }
    } else if (kind === 'flowers') {
      put(P, 'accent', ball(18 + r() * 12, 14, 18 + r() * 12, 10), tip[0], tip[1], tip[2]);
      for (let k = 0; k < 2; k++) F.leaf([lerp(mid[0], tip[0], 0.2 + k * 0.3), lerp(mid[1], tip[1], 0.2 + k * 0.3), lerp(mid[2], tip[2], 0.2 + k * 0.3)], [Math.cos(a + k * 2), 0.6, Math.sin(a + k * 2)], 60, 24);
    } else {
      for (let k = 0; k < 9; k++) {
        const t = 0.15 + (k / 9) * 0.85;
        const p: V3 = [lerp(mid[0], tip[0], t), lerp(mid[1], tip[1], t), lerp(mid[2], tip[2], t)];
        const ang = a + k * 2.4;
        F.leaf(p, [Math.cos(ang), 0.35, Math.sin(ang)], 46, 34, { broadAt: 0.5, droop: 0.05 });
      }
    }
  }
  F.flush(P, 'leaf');
}

function vase(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const shape = param<string>(b, 'shape');
  const stems = param<string>(b, 'stems');
  const r = Math.min(W, D) / 2;
  // With stems the vessel is the lower part and the stems fill the rest of the height.
  const vh = stems === 'none' ? H : shape === 'bowl' ? H * 0.35 : H * 0.42;
  const vr = stems === 'none' ? r : r * 0.5;
  if (shape === 'donut') {
    const R = Math.min(W / 2, vh / 2) - Math.min(D / 2, vh * 0.2);
    const g = ring(R, Math.min(D / 2, vh * 0.2), 36);
    g.rotateX(Math.PI / 2);
    put(P, 'pot', g, W / 2, vh / 2, D / 2);
    put(P, 'pot', post(18, 22, 26, 12), W / 2, vh - 6, D / 2);
  } else {
    P.lathe('pot', vesselProfile(shape, vr, vh), W / 2, 0, D / 2, stems === 'none' ? W / (2 * r) : 1, stems === 'none' ? D / (2 * r) : 1);
  }
  stemsIn(P, b, stems, W / 2, vh, D / 2, r, H - vh);
}

function books(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const n = Math.max(1, Math.round(param<number>(b, 'count')));
  const r = rng(b.id);
  if (param<string>(b, 'arrangement') === 'row') {
    for (let i = 0; i < n; i++) {
      const w = W / n;
      put(P, `book${1 + Math.floor(r() * 4)}`, block(w - 2, H * (0.7 + r() * 0.3), D * (0.75 + r() * 0.25)), (i + 0.5) * w, (H * 0.85) / 2, D / 2);
    }
    return;
  }
  const withObject = param<boolean>(b, 'object');
  const stackH = withObject ? H * 0.6 : H;
  let y = 0;
  for (let i = 0; i < n; i++) {
    const t = stackH / n;
    const k = 1 - i * 0.07;
    put(P, `book${1 + Math.floor(r() * 4)}`, block(W * k, t - 1.5, D * k), W / 2 + (r() - 0.5) * 14, y + t / 2, D / 2 + (r() - 0.5) * 10, (r() - 0.5) * 14);
    put(P, 'paper', block(W * k - 6, t - 7, D * k - 3), W / 2 + 3, y + t / 2, D / 2 + 2, 0);
    y += t;
  }
  if (withObject) {
    const hr = Math.min(H - y, W * 0.3, D * 0.4);
    P.lathe('pot', [[hr * 0.5, 0], [hr, hr * 0.5], [hr * 0.86, hr * 0.9], [hr * 0.5, hr], [hr * 0.4, hr * 0.92]], W / 2, y, D / 2, 1, 1, 24);
  }
}

function sculpture(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const cx = W / 2, cz = D / 2, r = Math.min(W, D) / 2;
  const rr = rng(b.id);
  switch (style) {
    case 'arch': {
      const t = Math.min(W * 0.22, 80);
      const s = new THREE.Shape();
      s.moveTo(0, 0); s.lineTo(0, H - W / 2); s.absarc(W / 2, H - W / 2, W / 2, Math.PI, 0, true); s.lineTo(W, 0);
      s.lineTo(W - t, 0); s.lineTo(W - t, H - W / 2); s.absarc(W / 2, H - W / 2, W / 2 - t, 0, Math.PI, false); s.lineTo(t, 0); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false, curveSegments: 20 });
      g.scale(0.001, 0.001, 0.001);
      P.add('top', g);
      return;
    }
    case 'knot': {
      const g = new THREE.TorusKnotGeometry(Math.min(W, H) * 0.00028, Math.min(W, H) * 0.00011, 90, 12, 2, 3);
      g.scale(1, (H / Math.min(W, H)) * 0.9, D / Math.min(W, H) + 0.4);
      put(P, 'top', g, cx, H / 2, cz);
      return;
    }
    case 'ring': {
      const baseH = Math.min(50, H * 0.15);
      put(P, 'frame', soft(W * 0.7, baseH, D, 4), cx, baseH / 2, cz);
      const R = Math.min(W / 2, (H - baseH) / 2) - 14;
      const g = ring(R, 13, 48);
      g.rotateX(Math.PI / 2);
      put(P, 'top', g, cx, baseH + R + 13, cz);
      return;
    }
    case 'totem': {
      let y = 0;
      const n = 5;
      for (let i = 0; i < n; i++) {
        const h = (H / n) * (0.8 + rr() * 0.4);
        const k = rr();
        if (k < 0.4) put(P, 'top', ball(r * (0.6 + rr() * 0.4), h / 2, r * (0.6 + rr() * 0.4)), cx, y + h / 2, cz);
        else if (k < 0.7) put(P, 'top', post(r * (0.5 + rr() * 0.5), r * (0.4 + rr() * 0.5), h, 20), cx, y + h / 2, cz);
        else put(P, 'top', soft(r * 1.5, h, r * 1.5, 8), cx, y + h / 2, cz, rr() * 45);
        y += h * 0.94;
        if (y > H) break;
      }
      return;
    }
    case 'stones': {
      let y = 0;
      for (let i = 0; i < 4 && y < H; i++) {
        const k = 1 - i * 0.2;
        const h = Math.min(H - y, (H / 3.4) * k);
        put(P, 'top', ball((W / 2) * k, h / 2, (D / 2) * k, 16), cx + (rr() - 0.5) * 16, y + h / 2, cz + (rr() - 0.5) * 12, rr() * 90);
        y += h * 0.9;
      }
      return;
    }
    case 'bust': {
      const baseH = H * 0.16;
      put(P, 'frame', soft(W * 0.6, baseH, D * 0.6, 4), cx, baseH / 2, cz);
      P.lathe('top', [[W * 0.14, 0], [W * 0.18, H * 0.12], [W * 0.13, H * 0.22]], cx, baseH, cz);
      put(P, 'top', ball(W * 0.36, H * 0.3, D * 0.42, 24), cx, baseH + H * 0.5, cz);
      put(P, 'top', soft(W * 0.1, H * 0.2, D * 0.16, 14), cx, baseH + H * 0.46, cz + D * 0.4, 0, 8);
      return;
    }
    case 'candles': {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const x = (W * (i + 0.5)) / n, h = H * (0.5 + 0.22 * ((i * 2) % 3));
        P.lathe('top', [[W / n * 0.4, 0], [W / n * 0.42, 6], [9, 22], [8, h - 40], [22, h - 30], [22, h - 22], [12, h - 20]], x, 0, cz, 1, 1, 20);
        put(P, 'frame', post(10, 10, H - h, 10), x, h - 20 + (H - h) / 2, cz);
      }
      return;
    }
    case 'tray': {
      P.rbox('top', 0, W, 0, 16, 0, D, 6);
      P.box('top', 0, W, 16, 34, 0, 8); P.box('top', 0, W, 16, 34, D - 8, D); P.box('top', 0, 8, 16, 34, 8, D - 8); P.box('top', W - 8, W, 16, 34, 8, D - 8);
      put(P, 'book2', block(W * 0.42, 24, D * 0.6), W * 0.3, 28, cz, 6);
      put(P, 'frame', post(34, 30, H - 16, 20), W * 0.72, 16 + (H - 16) / 2, D * 0.38);
      put(P, 'frame', ball(26, 20, 26), W * 0.66, 36, D * 0.74);
      return;
    }
    default: {
      // Three spheres, each smaller than the one under it.
      const r0 = Math.min(r, H * 0.27);
      let y = 0;
      for (const k of [1, 0.78, 0.58]) { put(P, 'top', ball(r0 * k), cx, y + r0 * k, cz); y += r0 * k * 1.88; }
    }
  }
}

function artwork(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const frame = param<string>(b, 'frame');
  const art = param<string>(b, 'art');
  if (frame === 'round') {
    const r = Math.min(W, H) / 2;
    put(P, 'frame', ring(r - 12, 12, 56).rotateX(Math.PI / 2), W / 2, H / 2, D / 2);
    put(P, 'art', post(r - 14, r - 14, 6, 56).rotateX(Math.PI / 2), W / 2, H / 2, D / 2 + 2);
    return;
  }
  if (art === 'textile') {
    // A woven hanging on a rod, with a fringe.
    P.cyl('frame', 'x', [W / 2, H - 12, D / 2], 11, W + 60, 14);
    P.box('art', 10, W - 10, H * 0.14, H - 14, D / 2 - 5, D / 2 + 5);
    const n = Math.round(W / 22);
    for (let i = 0; i < n; i++) P.box('art', 12 + (i * (W - 24)) / n, 12 + (i * (W - 24)) / n + 9, 0, H * 0.14, D / 2 - 3, D / 2 + 3);
    return;
  }
  const fw = frame === 'none' ? 0 : frame === 'box' ? 28 : 16;
  const mount = frame === 'box' ? Math.min(W, H) * 0.1 : 0;
  if (fw > 0) {
    P.box('frame', 0, W, 0, fw, 0, D); P.box('frame', 0, W, H - fw, H, 0, D);
    P.box('frame', 0, fw, fw, H - fw, 0, D); P.box('frame', W - fw, W, fw, H - fw, 0, D);
    if (mount > 0) P.box('paper', fw, W - fw, fw, H - fw, 0, D * 0.55);
  }
  const z1 = frame === 'none' ? D : D * (mount > 0 ? 0.62 : 0.7);
  P.box('art', fw + mount, W - fw - mount, fw + mount, H - fw - mount, frame === 'none' ? 0 : D * 0.2, z1);
}

function standingMirror(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const shape = param<string>(b, 'shape');
  const lean = param<boolean>(b, 'lean') && b.elevation < 200;
  const fw = 16;
  const outline = (w: number, h: number): THREE.Shape => {
    const s = new THREE.Shape();
    const x0 = (W - w) / 2, y0 = (H - h) / 2;
    if (shape === 'round') { s.absellipse(W / 2, H / 2, w / 2, h / 2, 0, Math.PI * 2, false, 0); return s; }
    if (shape === 'pebble') {
      const o = ovalShape(w, h, 2.6, 0.07, b.id.length + 3);
      const pts = o.getPoints(1).map((p) => new THREE.Vector2(p.x + W / 2, p.y + H / 2));
      return new THREE.Shape(pts);
    }
    const r = shape === 'arch' || shape === 'pill' ? w / 2 : Math.min(18, w / 4);
    s.moveTo(x0 + (shape === 'pill' ? r : Math.min(r, 18)), y0);
    if (shape === 'pill') { s.lineTo(x0 + w - r, y0); s.absarc(x0 + w - r, y0 + r, r, -Math.PI / 2, 0, false); } else { s.lineTo(x0 + w, y0); }
    s.lineTo(x0 + w, y0 + h - r);
    s.absarc(x0 + w - r, y0 + h - r, r, 0, Math.PI / 2, false);
    s.lineTo(x0 + r, y0 + h);
    s.absarc(x0 + r, y0 + h - r, r, Math.PI / 2, Math.PI, false);
    if (shape === 'pill') { s.lineTo(x0, y0 + r); s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false); } else { s.lineTo(x0, y0); }
    s.closePath();
    return s;
  };
  const make = (s: THREE.Shape, z0: number, d: number) => {
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 28 });
    g.translate(0, 0, z0);
    if (lean) { g.rotateX(-0.09); g.translate(0, 0, H * 0.09); }
    g.scale(0.001, 0.001, 0.001);
    return g;
  };
  P.add('frame', make(outline(W, H), 0, D * 0.7));
  P.add('mirror', make(outline(W - 2 * fw, H - 2 * fw), D * 0.7, 3));
}

function tv(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const stand = param<boolean>(b, 'stand');
  const t = Math.min(D, 45);
  const y0 = stand ? 70 : 0;
  const z0 = stand ? D / 2 - t / 2 : 0;
  P.rbox('body', 0, W, y0, H, z0, z0 + t, 6);
  P.box(param<boolean>(b, 'on') ? 'art' : 'black', 8, W - 8, y0 + 8, H - 8, z0 + t, z0 + t + 2);
  if (stand) {
    P.rbox('body', W * 0.3, W * 0.7, 0, 12, 0, D, 4);
    P.box('body', W / 2 - 40, W / 2 + 40, 12, y0 + 20, D / 2 - 12, D / 2 + 12);
  }
}

function screen(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<string>(b, 'style');
  const n = clamp(Math.round(param<number>(b, 'panels')), 1, 6);
  const zig = param<boolean>(b, 'zigzag') && n > 1;
  const pw = W / n;
  const ang = zig ? 16 : 0;
  const t = Math.min(D, 32);
  for (let i = 0; i < n; i++) {
    const deg = (i % 2 === 0 ? 1 : -1) * ang;
    const addPart = (slotName: string, g: THREE.BufferGeometry, x: number, y: number) => {
      // Built flat round the panel's own centre, then turned and moved into its place in the fold.
      g.translate(x * 0.001, y * 0.001, 0);
      put(P, slotName, g, (i + 0.5) * pw, 0, D / 2, deg);
    };
    const st = 30;
    addPart('frame', block(st, H, t), -pw / 2 + st / 2 + 2, H / 2);
    addPart('frame', block(st, H, t), pw / 2 - st / 2 - 2, H / 2);
    addPart('frame', block(pw - 4, st + 10, t), 0, H - (st + 10) / 2);
    addPart('frame', block(pw - 4, st + 30, t), 0, 60 + (st + 30) / 2);
    const iw = pw - 2 * st - 4, y0 = 60 + st + 30, ih = H - y0 - st - 10;
    if (style === 'slat') {
      const k = Math.max(3, Math.floor(iw / 46));
      for (let j = 0; j < k; j++) addPart('frame', block(22, ih, t * 0.8), -iw / 2 + ((j + 0.5) * iw) / k, y0 + ih / 2);
    } else if (style === 'solid') {
      addPart('frame', block(iw, ih, t * 0.5), 0, y0 + ih / 2);
    } else {
      addPart('shade', block(iw, ih, 3), 0, y0 + ih / 2);
      if (style === 'shoji') {
        // The lattice in front of the paper.
        const cols = Math.max(2, Math.round(iw / 190)), rows = Math.max(3, Math.round(ih / 260));
        for (let j = 1; j < cols; j++) addPart('frame', block(9, ih, t * 0.45), -iw / 2 + (j * iw) / cols, y0 + ih / 2);
        for (let j = 1; j < rows; j++) addPart('frame', block(iw, 9, t * 0.45), 0, y0 + (j * ih) / rows);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Plants
// ---------------------------------------------------------------------------------------------

function plant(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const species = param<string>(b, 'species');
  const potStyle = param<string>(b, 'pot');
  const r = rng(`${b.id}:${param<number>(b, 'seed')}`);
  const cx = W / 2, cz = D / 2, R = Math.min(W, D) / 2;
  const tree = ['olive', 'fiddle', 'rubber', 'bamboo', 'palm'].includes(species);
  // The pot: a share of the plant's size, on a stand for 'legs'.
  const standH = potStyle === 'legs' ? clamp(H * 0.3, 150, 420) : 0;
  const potH = potStyle === 'bowl' ? clamp(H * 0.14, 60, 220) : clamp(H * (tree ? 0.2 : 0.32), 90, 480);
  const potR = clamp(R * (tree ? 0.42 : potStyle === 'bowl' ? 0.8 : 0.55), 50, 330);
  const y0 = standH;
  const prof: [number, number][] = potStyle === 'cylinder'
    ? [[potR * 0.96, 0], [potR, potH * 0.04], [potR, potH], [potR * 0.9, potH], [potR * 0.9, potH * 0.85]]
    : potStyle === 'bowl'
      ? [[potR * 0.5, 0], [potR * 0.8, potH * 0.3], [potR, potH], [potR * 0.92, potH], [potR * 0.74, potH * 0.8]]
      : potStyle === 'basket'
        ? [[potR * 0.82, 0], [potR * 0.96, potH * 0.12], [potR, potH * 0.55], [potR * 0.92, potH], [potR * 0.84, potH], [potR * 0.84, potH * 0.85]]
        : [[potR * 0.62, 0], [potR * 0.68, potH * 0.04], [potR, potH], [potR * 0.92, potH], [potR * 0.9, potH * 0.86]];
  P.lathe('pot', prof, cx, y0, cz, 1, 1, potStyle === 'basket' ? 20 : 36);
  if (potStyle === 'basket') for (let i = 1; i < 7; i++) put(P, 'pot', ring(potR * (0.88 + 0.1 * Math.sin((i / 7) * Math.PI)), 5, 20), cx, y0 + (i * potH) / 7, cz);
  put(P, 'soil', post(potR * 0.9, potR * 0.9, 6, 24), cx, y0 + potH * 0.86, cz);
  if (standH > 0) {
    for (let i = 0; i < 3; i++) {
      const a = (i * TAU) / 3 + 0.3;
      leg(P, 'trunk', cx + Math.cos(a) * potR * 0.7, cz + Math.sin(a) * potR * 0.7, standH + potH * 0.5, 9, { taper: 0.8, splayX: Math.cos(a) * 7, splayZ: Math.sin(a) * 7 });
    }
    put(P, 'trunk', ring(potR * 0.74, 7, 24), cx, standH - 4, cz);
  }
  const soil = y0 + potH * 0.86;
  const top = H;
  const F = new Foliage();
  const dirTo = (a: number, up: number): V3 => [Math.cos(a) * Math.sqrt(1 - up * up), up, Math.sin(a) * Math.sqrt(1 - up * up)];

  switch (species) {
    case 'olive': case 'bonsai': {
      const bonsai = species === 'bonsai';
      // A slender, slightly crooked trunk dividing into a few branches, each with a cloud of small leaves.
      const trunkTop = soil + (top - soil) * (bonsai ? 0.45 : 0.5);
      const sway = R * (bonsai ? 0.5 : 0.12);
      const mid: V3 = [cx + (r() - 0.5) * sway * 2, lerp(soil, trunkTop, 0.5), cz + (r() - 0.5) * sway * 2];
      const fork: V3 = [cx + (r() - 0.5) * sway, trunkTop, cz + (r() - 0.5) * sway];
      stem(P, 'trunk', [[cx, soil - 20, cz], mid, fork], clamp(H * (bonsai ? 0.05 : 0.014), 7, 34), clamp(H * 0.008, 4, 16));
      const nb = bonsai ? 3 : 6;
      for (let i = 0; i < nb; i++) {
        const a = (i * TAU) / nb + r();
        const reach = R * (bonsai ? 0.75 : 0.62) * (0.6 + r() * 0.4);
        const tip: V3 = [cx + Math.cos(a) * reach, lerp(trunkTop, top, bonsai ? 0.35 + r() * 0.5 : 0.55 + r() * 0.4), cz + Math.sin(a) * reach];
        const elbow: V3 = [lerp(fork[0], tip[0], 0.5), lerp(fork[1], tip[1], 0.35), lerp(fork[2], tip[2], 0.5)];
        stem(P, 'trunk', [fork, elbow, tip], clamp(H * 0.006, 3, 11), 1.5);
        const leaves = bonsai ? 60 : 130;
        const cloud = R * (bonsai ? 0.42 : 0.36);
        for (let k = 0; k < leaves; k++) {
          const t = Math.pow(r(), 0.6);
          const base: V3 = [lerp(elbow[0], tip[0], t) + (r() - 0.5) * cloud * 2, lerp(elbow[1], tip[1], t) + (r() - 0.5) * cloud * (bonsai ? 0.7 : 1.5), lerp(elbow[2], tip[2], t) + (r() - 0.5) * cloud * 2];
          if (base[1] > top) base[1] = top - r() * 40;
          F.leaf(base, dirTo(r() * TAU, r() * 0.7 - 0.2), bonsai ? 26 : 62 + r() * 30, bonsai ? 14 : 21, { droop: 0.1, up: dirTo(r() * TAU, 0.5) });
        }
      }
      break;
    }
    case 'fiddle': case 'rubber': {
      // One or two upright stems with large leaves spiralling up them.
      const big = species === 'fiddle';
      const stems = H > 1100 ? 2 : 1;
      for (let sIdx = 0; sIdx < stems; sIdx++) {
        const ox = stems > 1 ? (sIdx - 0.5) * potR * 0.7 : 0;
        const tipX = cx + ox + (r() - 0.5) * R * 0.3, tipZ = cz + (r() - 0.5) * R * 0.3;
        const sTop = top - (big ? 180 : 120) - sIdx * (top - soil) * 0.15;
        stem(P, 'trunk', [[cx + ox, soil - 20, cz], [lerp(cx + ox, tipX, 0.5), lerp(soil, sTop, 0.5), cz], [tipX, sTop, tipZ]], clamp(H * 0.011, 5, 20), 4);
        const start = soil + (sTop - soil) * (H > 1100 ? 0.4 : 0.1);
        const n = Math.max(6, Math.round((sTop - start) / (big ? 75 : 60)));
        for (let k = 0; k < n; k++) {
          const t = k / (n - 1);
          const y = lerp(start, sTop, t);
          const a = k * 2.4 + sIdx;
          const len = clamp(R * (big ? 0.95 : 0.8) * (1 - t * 0.35), 60, big ? 380 : 300);
          F.leaf([lerp(cx + ox, tipX, t), y, lerp(cz, tipZ, t)], dirTo(a, 0.35 + t * 0.4), len, len * (big ? 0.62 : 0.48), { broadAt: big ? 0.6 : 0.5, droop: 0.2, fold: 0.1, round: true });
        }
      }
      break;
    }
    case 'palm': case 'fern': case 'grass': {
      // Arching fronds from the pot; palm and fern have leaflets down each side.
      const fern = species === 'fern', grass = species === 'grass';
      const n = grass ? 70 : fern ? 18 : 10;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n + r() * 0.6;
        const reach = R * (0.5 + r() * 0.5);
        const height = (top - soil) * (grass ? 0.6 + r() * 0.4 : fern ? 0.5 + r() * 0.5 : 0.7 + r() * 0.3);
        const p1: V3 = [cx + Math.cos(a) * reach * 0.3, soil + height * 0.75, cz + Math.sin(a) * reach * 0.3];
        const p2: V3 = [cx + Math.cos(a) * reach, soil + height * (fern ? 0.55 : grass ? 0.9 : 0.8), cz + Math.sin(a) * reach];
        if (grass) {
          F.leaf([cx + (r() - 0.5) * potR, soil, cz + (r() - 0.5) * potR], [p2[0] - cx, height, p2[2] - cz], Math.hypot(reach, height), 9, { droop: 0.35, broadAt: 0.3, up: [Math.sin(a), 0, -Math.cos(a)] });
          continue;
        }
        const p0: V3 = [cx + Math.cos(a) * potR * 0.2, soil - 10, cz + Math.sin(a) * potR * 0.2];
        stem(P, 'trunk', [p0, p1, p2], fern ? 3 : 6, 1.2);
        const pairs = fern ? 11 : 13;
        for (let k = 1; k <= pairs; k++) {
          const t = 0.25 + (k / pairs) * 0.75;
          // Point on the frond (quadratic through p0, p1, p2).
          const q = (j: 0 | 1 | 2) => (1 - t) * (1 - t) * p0[j] + 2 * t * (1 - t) * p1[j] + t * t * p2[j];
          const at: V3 = [q(0), q(1), q(2)];
          const len = (fern ? 60 : 230) * Math.sin(Math.PI * (0.15 + t * 0.8)) * (R / 450 + 0.35);
          for (const s of [-1, 1]) F.leaf(at, [Math.cos(a) * 0.5 - Math.sin(a) * s, fern ? 0.1 : -0.15, Math.sin(a) * 0.5 + Math.cos(a) * s], len, fern ? len * 0.3 : len * 0.14, { droop: 0.25, broadAt: 0.3 });
        }
      }
      break;
    }
    case 'monstera': {
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n + r();
        const reach = R * (0.3 + r() * 0.5);
        const h = (top - soil) * (0.45 + r() * 0.5);
        const tip: V3 = [cx + Math.cos(a) * reach, soil + h, cz + Math.sin(a) * reach];
        stem(P, 'trunk', [[cx + Math.cos(a) * 20, soil - 10, cz + Math.sin(a) * 20], [lerp(cx, tip[0], 0.3), soil + h * 0.7, lerp(cz, tip[2], 0.3)], tip], 5, 3);
        const len = clamp(R * 0.75, 90, 360);
        F.leaf(tip, dirTo(a, -0.15), len, len * 0.85, { broadAt: 0.35, droop: 0.25, fold: 0.05, round: true });
      }
      break;
    }
    case 'snake': {
      const n = 13;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU;
        const off = r() * potR * 0.7;
        const h = (top - soil) * (0.55 + r() * 0.45);
        F.leaf([cx + Math.cos(a) * off, soil - 5, cz + Math.sin(a) * off], [Math.cos(a) * 0.12, 1, Math.sin(a) * 0.12], h, clamp(R * 0.3, 30, 80), { droop: 0.02, fold: 0.25, broadAt: 0.4, up: dirTo(a + 1.5, 0) });
      }
      break;
    }
    case 'bamboo': {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n + r();
        const off = potR * 0.6 * r();
        const x = cx + Math.cos(a) * off, z = cz + Math.sin(a) * off;
        const h = (top - soil) * (0.75 + r() * 0.25);
        const lean = (r() - 0.5) * R * 0.4;
        stem(P, 'trunk', [[x, soil - 10, z], [x + lean * 0.4, soil + h * 0.5, z], [x + lean, soil + h, z + lean * 0.5]], 8, 5);
        for (let k = 0; k < 22; k++) {
          const t = 0.35 + r() * 0.65;
          const aa = r() * TAU;
          F.leaf([x + lean * t, soil + h * t, z + lean * 0.5 * t], dirTo(aa, -0.1 + r() * 0.4), 110 + r() * 60, 16, { droop: 0.3, broadAt: 0.35 });
        }
      }
      break;
    }
    default: {
      // Trailing: vines that spill over the pot and hang.
      const n = 8;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n + r();
        const len = (soil + b.elevation > 500 ? Math.min(b.elevation, 900) : 300) * (0.4 + r() * 0.6);
        const out = potR * 1.15;
        const p1: V3 = [cx + Math.cos(a) * out, soil + 30, cz + Math.sin(a) * out];
        const p2: V3 = [cx + Math.cos(a) * out * 1.1, soil - len, cz + Math.sin(a) * out * 1.1];
        stem(P, 'trunk', [[cx, soil, cz], p1, p2], 2.5, 1.5);
        const k = Math.max(4, Math.round(len / 55));
        for (let j = 0; j < k; j++) {
          const t = j / k;
          F.leaf([lerp(p1[0], p2[0], t), lerp(p1[1], p2[1], t), lerp(p1[2], p2[2], t)], dirTo(a + (j % 2 ? 1 : -1) * 1.2, -0.5), 70, 50, { broadAt: 0.4, round: true });
        }
      }
      for (let k = 0; k < 14; k++) F.leaf([cx + (r() - 0.5) * potR, soil, cz + (r() - 0.5) * potR], dirTo(r() * TAU, 0.6), 80, 55, { broadAt: 0.4, round: true });
    }
  }
  F.flush(P, 'leaf');
}

export const DECOR_BUILDERS: Partial<Record<BuiltIn['kind'], (P: Parts, b: BuiltIn) => void>> = {
  'table-lamp': tableLamp, 'floor-lamp': floorLamp, 'pendant-lamp': pendantLamp, 'wall-light': wallLight, 'ceiling-fan': ceilingFan,
  vase, books, sculpture, artwork, 'standing-mirror': standingMirror, tv, screen, plant,
};
