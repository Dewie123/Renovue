// Small modelling kit shared by the furniture and decor builders: soft boxes, spheres, tapered
// legs and leaves, placed and turned in the item's own frame (millimetres: x along the width, y up,
// z from the back towards the front). Everything lands in a `Parts` accumulator, one mesh per slot.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Parts } from './builtins3d';

const M = 0.001;
export type V3 = [number, number, number];
const rad = (d: number) => (d * Math.PI) / 180;

/** Repeatable random numbers from a seed (so a plant keeps its shape between rebuilds). */
export function rng(seed: string | number) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Put a geometry (built round the origin, in metres) at a point in mm, turned by degrees about y, then x, then z. */
export function put(P: Parts, slot: string, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
  if (rz) g.rotateZ(rad(rz));
  if (rx) g.rotateX(rad(rx));
  if (ry) g.rotateY(rad(ry));
  g.translate(x * M, y * M, z * M);
  P.add(slot, g);
  return g;
}

/** A soft-edged box of size w × h × d mm round the origin. */
export function soft(w: number, h: number, d: number, r: number, seg = 3) {
  const rr = Math.max(0.5, Math.min(r, w / 2 - 0.5, h / 2 - 0.5, d / 2 - 0.5));
  return new RoundedBoxGeometry(Math.max(1, w) * M, Math.max(1, h) * M, Math.max(1, d) * M, seg, rr * M);
}

export const block = (w: number, h: number, d: number) => new THREE.BoxGeometry(Math.max(0.5, w) * M, Math.max(0.5, h) * M, Math.max(0.5, d) * M);

/** Upright cylinder or cone round the origin: radius r0 at the bottom, r1 at the top. */
export const post = (r0: number, r1: number, h: number, seg = 20) => new THREE.CylinderGeometry(Math.max(0.01, r1) * M, Math.max(0.01, r0) * M, h * M, seg);

/** A ball squashed to rx × ry × rz mm (radii). */
export function ball(rx: number, ry = rx, rz = rx, seg = 20) {
  const g = new THREE.SphereGeometry(M, seg, Math.max(8, Math.round(seg * 0.7)));
  g.scale(rx, ry, rz);
  return g;
}

/** A ring lying flat (round the y axis): ring radius R, tube radius r. */
export function ring(R: number, r: number, seg = 40, arc = Math.PI * 2) {
  const g = new THREE.TorusGeometry(R * M, r * M, 10, seg, arc);
  g.rotateX(Math.PI / 2);
  return g;
}

/** Soft box given by its extents in mm (like Parts.rbox, but it can be turned afterwards). */
export function softAt(P: Parts, slot: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r: number, ry = 0, rx = 0, rz = 0) {
  if (x1 - x0 < 1 || y1 - y0 < 1 || z1 - z0 < 1) return;
  put(P, slot, soft(x1 - x0, y1 - y0, z1 - z0, r), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, ry, rx, rz);
}

/** A leg from a point on the floor up to (and a little into) the underside: round or square, tapered, optionally splayed. */
export function leg(P: Parts, slot: string, x: number, z: number, h: number, r: number, o: { taper?: number; square?: boolean; splayX?: number; splayZ?: number; y0?: number } = {}) {
  const top = r, bottom = r * (o.taper ?? 0.7);
  const g = o.square ? post(bottom * 1.25, top * 1.25, h, 4) : post(bottom, top, h, 14);
  if (o.square) g.rotateY(Math.PI / 4);
  const sx = o.splayX ?? 0, sz = o.splayZ ?? 0;
  // Lean the leg so its foot is splayed outwards while its top stays under the seat.
  put(P, slot, g, x + (Math.tan(rad(sx)) * h) / 2, (o.y0 ?? 0) + h / 2, z + (Math.tan(rad(sz)) * h) / 2, 0, -sz, sx);
}

/** Four legs inset from the corners of a w × d footprint starting at (x0, z0). */
export function legs4(P: Parts, slot: string, x0: number, x1: number, z0: number, z1: number, h: number, r: number, inset = 60, o: { taper?: number; square?: boolean; splay?: number; y0?: number } = {}) {
  for (const [sx, x] of [[-1, x0 + inset], [1, x1 - inset]] as const) {
    for (const [sz, z] of [[-1, z0 + inset], [1, z1 - inset]] as const) {
      leg(P, slot, x, z, h, r, { taper: o.taper, square: o.square, y0: o.y0, splayX: sx * (o.splay ?? 0), splayZ: sz * (o.splay ?? 0) });
    }
  }
}

/** A loose cushion: a plump soft box, leaning back by `tilt` degrees. */
export function cushion(P: Parts, slot: string, x: number, y: number, z: number, w: number, h: number, t: number, tilt = 15, ry = 0) {
  const g = soft(w, h, t, Math.min(t * 0.48, 60), 4);
  put(P, slot, g, x, y + h / 2, z, ry, -tilt);
}

/** A rounded plan outline (super-ellipse) of w × d mm round the origin, as a shape in (x, z). */
export function ovalShape(w: number, d: number, power = 2, wobble = 0, seed = 1): THREE.Shape {
  const s = new THREE.Shape();
  const r = rng(seed);
  const ph = [r() * 6.28, r() * 6.28];
  const n = 56;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a), sn = Math.sin(a);
    const k = 1 + wobble * (Math.sin(a * 2 + ph[0]) * 0.6 + Math.sin(a * 3 + ph[1]) * 0.4);
    const px = (Math.sign(c) * Math.pow(Math.abs(c), 2 / power) * w * k) / 2;
    const pz = (Math.sign(sn) * Math.pow(Math.abs(sn), 2 / power) * d * k) / 2;
    if (i === 0) s.moveTo(px, pz); else s.lineTo(px, pz);
  }
  return s;
}

/**
 * A slab with a plan outline, from y0 up by h (mm), centred at (cx, cz). The shape is in mm.
 * (Parts.extrudeY expects the shape in metres-free mm at the origin; this places it.)
 */
export function slab(P: Parts, slot: string, shape: THREE.Shape, cx: number, cz: number, y0: number, h: number, bevel = 0) {
  const bt = Math.max(0, Math.min(bevel, h / 2 - 0.1));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.1, h - 2 * bt), bevelEnabled: bt > 0, bevelThickness: bt, bevelSize: bt, bevelOffset: -bt, bevelSegments: 3, curveSegments: 24,
  });
  g.rotateX(Math.PI / 2); // shape y -> +z, extrusion -> -y
  g.translate(cx, y0 + h - bt, cz);
  g.scale(M, M, M);
  P.add(slot, g);
}

// ---- Leaves -------------------------------------------------------------------------------------

/** Collects leaf triangles (both faces) so a whole plant's foliage becomes one geometry. */
export class Foliage {
  private pos: number[] = [];

  /**
   * One leaf from `base` along `dir` (need not be unit), `len` long and `width` wide at its
   * broadest, folded a little along its midrib and drooping at the tip. `up` chooses which way
   * its face looks (roughly); it defaults to straight up.
   */
  leaf(base: V3, dir: V3, len: number, width: number, o: { droop?: number; fold?: number; up?: V3; broadAt?: number; round?: boolean } = {}) {
    const d = new THREE.Vector3(...dir).normalize();
    const up = new THREE.Vector3(...(o.up ?? [0, 1, 0]));
    let side = new THREE.Vector3().crossVectors(d, up);
    if (side.lengthSq() < 1e-6) side = new THREE.Vector3(1, 0, 0);
    side.normalize();
    const nrm = new THREE.Vector3().crossVectors(side, d).normalize();
    const b = new THREE.Vector3(...base);
    const at = (t: number, s: number, lift: number) => b.clone().addScaledVector(d, len * t).addScaledVector(side, (width / 2) * s).addScaledVector(nrm, lift);
    const droop = (o.droop ?? 0.12) * len;
    const fold = (o.fold ?? 0.12) * width;
    const k = o.broadAt ?? 0.45;
    if (o.round) {
      // A broad leaf with a curved outline: strips either side of the midrib, bending down to the tip.
      const n = 6;
      const half = (t: number) => (t < k ? Math.sin((Math.PI / 2) * (t / k)) : Math.cos((Math.PI / 2) * ((t - k) / (1 - k)))) ** 0.8;
      const sag = (t: number) => -droop * t * t;
      let pm = at(0, 0, 0), pl = pm, pr = pm;
      for (let i = 1; i <= n; i++) {
        const t = i / n, w = i === n ? 0 : half(t);
        const m = at(t, 0, sag(t) - fold * w), l = at(t, -w, sag(t)), r = at(t, w, sag(t));
        for (const [a, c, e] of [[pm, pl, l], [pm, l, m], [pm, m, r], [pm, r, pr]] as const) {
          this.pos.push(a.x, a.y, a.z, c.x, c.y, c.z, e.x, e.y, e.z);
          this.pos.push(a.x, a.y, a.z, e.x, e.y, e.z, c.x, c.y, c.z);
        }
        pm = m; pl = l; pr = r;
      }
      return;
    }
    const p0 = at(0, 0, 0);
    const mid = at(k, 0, -fold - droop * 0.25);
    const l = at(k, -1, -droop * 0.25);
    const r = at(k, 1, -droop * 0.25);
    const tip = at(1, 0, -droop);
    for (const [a, c, e] of [[p0, l, mid], [p0, mid, r], [l, tip, mid], [mid, tip, r]] as const) {
      this.pos.push(a.x, a.y, a.z, c.x, c.y, c.z, e.x, e.y, e.z);
      this.pos.push(a.x, a.y, a.z, e.x, e.y, e.z, c.x, c.y, c.z); // the other face
    }
  }

  get empty() { return this.pos.length === 0; }

  /** Add everything collected to a slot. */
  flush(P: Parts, slot: string) {
    if (!this.pos.length) return;
    const g = new THREE.BufferGeometry();
    const arr = new Float32Array(this.pos.length);
    for (let i = 0; i < arr.length; i++) arr[i] = this.pos[i] * M;
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    g.computeVertexNormals();
    P.add(slot, g);
    this.pos = [];
  }
}

/** A stem or branch through points (mm), tapering from r0 to r1. */
export function stem(P: Parts, slot: string, pts: V3[], r0: number, r1 = r0 * 0.5) {
  if (pts.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0] * M, p[1] * M, p[2] * M)), false, 'centripetal');
  const seg = Math.max(4, pts.length * 4);
  const g = new THREE.TubeGeometry(curve, seg, r0 * M, 7, false);
  // Taper: pull each ring towards the centre line in proportion to how far along it is.
  const pos = g.getAttribute('position');
  const ringSize = 8;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg);
    const k = (r0 + (r1 - r0) * (i / seg)) / r0;
    for (let j = 0; j < ringSize; j++) {
      const idx = i * ringSize + j;
      pos.setXYZ(idx, c.x + (pos.getX(idx) - c.x) * k, c.y + (pos.getY(idx) - c.y) * k, c.z + (pos.getZ(idx) - c.z) * k);
    }
  }
  P.add(slot, g);
}
