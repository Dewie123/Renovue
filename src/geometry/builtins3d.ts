// Built-ins in 3D: kitchen runs, wall and tall units, appliances, wardrobes and carpentry,
// sanitary ware, shower screens and services, as true-size parametric geometry.
//
// Each built-in is modelled in its own local frame (millimetres while building, metres in the
// scene): x along the width from the back-left corner, y up from its underside (elevation), z from
// the back (wall side, z = 0) towards the front (z = depth). The group is then placed at the
// back-left corner and turned by the plan rotation, so local +x = u and local +z = f in plan.
//
// The details that make built-ins read as real are modelled: 3 mm shadow gaps between door and
// drawer fronts, separate leaves, handles, recessed plinths, counter overhangs, recessed sink
// bowls with drains, hob glass with burners or zones, lathe-turned ceramics, bevelled glass
// shower screens with profiles and hinges, a rain shower set and so on. Parts are merged into one
// mesh per material slot, each tagged `builtin:<id>:<slot>` for scheme overrides and picking.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { BuiltIn, Material, Project, Vec2 } from '../model/types';
import { catalogueEntry, centreOf, param, slotDefault, splitLeaves } from '../model/builtins';
import { DEFAULT_MATERIALS } from '../model/presets';
import { surfaceMaterialId } from '../model/store';
import { getMaterial } from '../render/materials';
import { lampLight, type LampLight } from '../model/furniture';
import { lightRgb } from '../render/color';
import { paintArt, type ArtStyle } from '../render/artwork';
import { surfaceKind, swatchSizeMm } from '../render/procedural';
import { FURNITURE_BUILDERS } from './furniture3d';
import { DECOR_BUILDERS } from './decor3d';

const M = 0.001;
const GAP = 3; // shadow gap between fronts, mm
const FRONT = 18; // door / drawer front thickness, mm
const PANEL = 18; // carcass board, mm

type V3 = [number, number, number];

/** Fixed (not user-editable) part materials. */
const FIXED: Record<string, string> = {
  dark: 'rubber-black', steel: 'stainless-steel', castiron: 'cast-iron', ring: 'metal-alu', black: 'glass-ceramic-black',
  book1: 'int-book-1', book2: 'int-book-2', book3: 'int-book-3', book4: 'int-book-4', paper: 'int-paper', soil: 'int-soil',
};
/** Small fixed finishes that are not worth a place in the user's library (book covers, soil…). */
const internal = (id: string, name: string, color: string, roughness: number): Material => ({
  id, name, category: 'other', color, roughness, metalness: 0, clearcoat: 0, openness: 0, sizeW: 1000, sizeH: 1000,
  pattern: 'none', groutWidth: 2, groutColor: '#bdb8ae', variation: 0.04, rotation: 0,
});
const INTERNAL: Material[] = [
  internal('int-book-1', 'Book cover, cream', '#e3d9c6', 0.8), internal('int-book-2', 'Book cover, clay', '#a9765a', 0.8),
  internal('int-book-3', 'Book cover, ink', '#2f3338', 0.75), internal('int-book-4', 'Book cover, sage', '#8d9682', 0.8),
  internal('int-paper', 'Paper', '#efeadf', 0.9), internal('int-soil', 'Potting soil', '#2f2620', 1),
];
const DEFAULTS = new Map([...DEFAULT_MATERIALS, ...INTERNAL].map((m) => [m.id, m]));

let ledMat: THREE.MeshStandardMaterial | null = null;
function led() {
  if (!ledMat) {
    ledMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(1, 0.86, 0.66), emissiveIntensity: 6000, roughness: 0.5 });
    ledMat.name = 'LED strip';
  }
  return ledMat;
}

// ---------------------------------------------------------------------------------------------
// Part accumulator
// ---------------------------------------------------------------------------------------------

export class Parts {
  slots = new Map<string, THREE.BufferGeometry[]>();

  add(slot: string, g: THREE.BufferGeometry) {
    if (!this.slots.has(slot)) this.slots.set(slot, []);
    this.slots.get(slot)!.push(g);
    return g;
  }

  /** Axis-aligned box from mm extents. */
  box(slot: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    if (w < 0.2 || h < 0.2 || d < 0.2) return;
    const g = new THREE.BoxGeometry(w * M, h * M, d * M);
    g.translate(((x0 + x1) / 2) * M, ((y0 + y1) / 2) * M, ((z0 + z1) / 2) * M);
    this.add(slot, g);
  }

  /** Rounded box (radius r, mm). */
  rbox(slot: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r: number, seg = 3) {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    if (w < 0.2 || h < 0.2 || d < 0.2) return;
    const rr = Math.max(0.1, Math.min(r, w / 2 - 0.05, h / 2 - 0.05, d / 2 - 0.05));
    const g = new RoundedBoxGeometry(w * M, h * M, d * M, seg, rr * M);
    g.translate(((x0 + x1) / 2) * M, ((y0 + y1) / 2) * M, ((z0 + z1) / 2) * M);
    this.add(slot, g);
  }

  /** Cylinder along an axis, centred at c (mm). r2 = radius at the far end (defaults to r). */
  cyl(slot: string, axis: 'x' | 'y' | 'z', c: V3, r: number, len: number, seg = 24, r2 = r) {
    const g = new THREE.CylinderGeometry(r2 * M, r * M, len * M, seg);
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    g.translate(c[0] * M, c[1] * M, c[2] * M);
    this.add(slot, g);
  }

  /** Lathe profile [radius, y] (mm) turned about the vertical axis at (cx, cz), optionally scaled to an oval. */
  lathe(slot: string, pts: [number, number][], cx: number, y0: number, cz: number, sx = 1, sz = 1, seg = 48) {
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r) * M, y * M)), seg);
    g.scale(sx, 1, sz);
    g.translate(cx * M, y0 * M, cz * M);
    this.add(slot, g);
  }

  /** Tube along a polyline / smooth path (mm). */
  tube(slot: string, pts: V3[], r: number, seg = 32, smooth = true) {
    const v = pts.map((p) => new THREE.Vector3(p[0] * M, p[1] * M, p[2] * M));
    const curve = smooth ? new THREE.CatmullRomCurve3(v, false, 'centripetal') : new THREE.CatmullRomCurve3(v, false, 'catmullrom', 0);
    this.add(slot, new THREE.TubeGeometry(curve, seg, r * M, 12, false));
    // Close the ends with small discs so cut tubes do not look hollow.
    for (const end of [v[0], v[v.length - 1]]) {
      const s = new THREE.SphereGeometry(r * M, 12, 8);
      s.translate(end.x, end.y, end.z);
      this.add(slot, s);
    }
  }

  /** Vertical extrusion of a plan shape given in (x, z) mm, from y0 up by h, with an optional bevel. */
  extrudeY(slot: string, shape: THREE.Shape, y0: number, h: number, bevel = 0) {
    const bt = Math.min(bevel, h / 2 - 0.05);
    const depth = Math.max(0.05, h - 2 * Math.max(0, bt));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth * M, bevelEnabled: bt > 0, bevelThickness: bt * M, bevelSize: bt * M, bevelOffset: -bt * M, bevelSegments: 3, curveSegments: 24,
    });
    // Shape (sx, sy) extruded along +e -> rotate so sy -> +z and e -> -y, then lift to [y0, y0 + h].
    g.rotateX(Math.PI / 2);
    g.translate(0, (y0 + h - Math.max(0, bt)) * M, 0);
    this.add(slot, g);
  }

  /** Extrusion of an elevation shape in (x, y) mm along +z from z0 by d. */
  extrudeZ(slot: string, shape: THREE.Shape, z0: number, d: number, bevel = 0) {
    const bt = Math.min(bevel, d / 2 - 0.05);
    const depth = Math.max(0.05, d - 2 * Math.max(0, bt));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth * M, bevelEnabled: bt > 0, bevelThickness: bt * M, bevelSize: bt * M, bevelOffset: -bt * M, bevelSegments: 3, curveSegments: 32,
    });
    g.translate(0, 0, (z0 + Math.max(0, bt)) * M);
    this.add(slot, g);
  }

  /** Extrusion of a side profile given as (z, y) mm points along +x from x0 by len. */
  extrudeX(slot: string, profile: [number, number][], x0: number, len: number, bevel = 0) {
    const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z * M, y * M)));
    const bt = Math.min(bevel, len / 2 - 0.05);
    const depth = Math.max(0.05, len - 2 * Math.max(0, bt));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth * M, bevelEnabled: bt > 0, bevelThickness: bt * M, bevelSize: bt * M, bevelOffset: -bt * M, bevelSegments: 3, curveSegments: 16,
    });
    // (sx, sy, e) -> (e, sy, -sx): e runs along +x, -sx = z.
    g.rotateY(Math.PI / 2);
    g.translate((x0 + Math.max(0, bt)) * M, 0, 0);
    this.add(slot, g);
  }
}

// ---- Shapes (metres) -------------------------------------------------------------------------

function roundRectPath(path: THREE.Path | THREE.Shape, x0: number, y0: number, x1: number, y1: number, r: number) {
  const rr = Math.max(0.01, Math.min(r, (x1 - x0) / 2 - 0.01, (y1 - y0) / 2 - 0.01));
  const [a, b, c, d, R] = [x0 * M, y0 * M, x1 * M, y1 * M, rr * M];
  path.moveTo(a + R, b);
  path.lineTo(c - R, b);
  path.quadraticCurveTo(c, b, c, b + R);
  path.lineTo(c, d - R);
  path.quadraticCurveTo(c, d, c - R, d);
  path.lineTo(a + R, d);
  path.quadraticCurveTo(a, d, a, d - R);
  path.lineTo(a, b + R);
  path.quadraticCurveTo(a, b, a + R, b);
  return path;
}

const roundRect = (x0: number, y0: number, x1: number, y1: number, r: number) => roundRectPath(new THREE.Shape(), x0, y0, x1, y1, r) as THREE.Shape;
const roundRectHole = (x0: number, y0: number, x1: number, y1: number, r: number) => roundRectPath(new THREE.Path(), x0, y0, x1, y1, r) as THREE.Path;

/** Open-topped bowl: walls of thickness `t` around a rounded inner rectangle, with a floor. */
function bowl(P: Parts, slot: string, cx: number, cz: number, iw: number, id: number, r: number, yTop: number, depth: number, t: number, bottomCap = true) {
  const outer = roundRect(cx - iw / 2 - t, cz - id / 2 - t, cx + iw / 2 + t, cz + id / 2 + t, r + t);
  outer.holes.push(roundRectHole(cx - iw / 2, cz - id / 2, cx + iw / 2, cz + id / 2, r));
  P.extrudeY(slot, outer, yTop - depth, depth, Math.min(2, t / 3));
  P.extrudeY(slot, roundRect(cx - iw / 2 - 0.5, cz - id / 2 - 0.5, cx + iw / 2 + 0.5, cz + id / 2 + 0.5, r), yTop - depth, Math.max(t, 4));
  if (bottomCap) P.extrudeY(slot, roundRect(cx - iw / 2 - t, cz - id / 2 - t, cx + iw / 2 + t, cz + id / 2 + t, r + t), yTop - depth - 1, 2);
  // Waste outlet.
  P.cyl('steel', 'y', [cx, yTop - depth + Math.max(t, 4) + 0.6, cz], 32, 1.2);
  P.cyl('dark', 'y', [cx, yTop - depth + Math.max(t, 4) + 0.9, cz], 22, 1.2);
}

// ---------------------------------------------------------------------------------------------
// Fronts and handles
// ---------------------------------------------------------------------------------------------

type HandleStyle = 'bar' | 'knob' | 'jpull' | 'edge' | 'none';
type HandleEdge = 'left' | 'right' | 'top' | 'bottom';

/** A handle on a front face at z, centred at (x, y), running vertically or horizontally. */
function handle(P: Parts, style: HandleStyle, x: number, y: number, z: number, vertical: boolean, len: number) {
  if (style === 'bar') {
    const off = 32; // stand-off
    P.cyl('handle', vertical ? 'y' : 'x', [x, y, z + off], 6, len, 16);
    const h = (len / 2) - 20;
    for (const s of [-1, 1]) {
      const p: V3 = vertical ? [x, y + s * h, z + off / 2] : [x + s * h, y, z + off / 2];
      P.cyl('handle', 'z', p, 5, off, 12);
    }
  } else if (style === 'knob') {
    P.cyl('handle', 'z', [x, y, z + 12], 8, 24, 16);
    P.cyl('handle', 'z', [x, y, z + 26], 15, 6, 24);
  }
}

/**
 * One door or drawer front filling the cell [x0,x1]×[y0,y1] at the carcass front z, with shadow
 * gaps, and its handle on `edge` (the opening edge for doors, the top for drawers).
 */
function front(P: Parts, x0: number, x1: number, y0: number, y1: number, z: number, style: HandleStyle, edge: HandleEdge, opts: { handleLen?: number; handleY?: number; slot?: string } = {}) {
  const slot = opts.slot ?? 'front';
  let a = x0 + GAP / 2, b = x1 - GAP / 2, c = y0 + GAP / 2, d = y1 - GAP / 2;
  if (b - a < 20 || d - c < 20) return;
  if (style === 'jpull') {
    // Handleless: the front stops short of the edge, leaving a finger channel lined with an aluminium profile.
    const ch = 24;
    if (edge === 'top') { d -= ch; P.box('handle', a, b, d + 2, d + ch, z - 2, z + 6); }
    if (edge === 'bottom') { c += ch; P.box('handle', a, b, c - ch, c - 2, z - 2, z + 6); }
    if (edge === 'left') { a += ch; P.box('handle', a - ch, a - 2, c, d, z - 2, z + 6); }
    if (edge === 'right') { b -= ch; P.box('handle', b + 2, b + ch, c, d, z - 2, z + 6); }
  }
  P.box(slot, a, b, c, d, z, z + FRONT);
  const zf = z + FRONT;
  if (style === 'edge') {
    const w = 3, proud = 14;
    if (edge === 'top' || edge === 'bottom') {
      const L = Math.min(b - a - 40, 300);
      const yy = edge === 'top' ? d : c;
      P.box('handle', (a + b) / 2 - L / 2, (a + b) / 2 + L / 2, yy - (edge === 'top' ? 0 : w), yy + (edge === 'top' ? w : 0), z - 2, zf + proud);
    } else {
      const L = Math.min(d - c - 40, opts.handleLen ?? 300);
      const yc = opts.handleY !== undefined ? Math.max(c + L / 2, Math.min(d - L / 2, opts.handleY)) : (c + d) / 2;
      const xx = edge === 'left' ? a : b;
      P.box('handle', xx - (edge === 'left' ? w : 0), xx + (edge === 'left' ? 0 : w), yc - L / 2, yc + L / 2, z - 2, zf + proud);
    }
    return;
  }
  if (style !== 'bar' && style !== 'knob') return;
  const inset = 45;
  if (edge === 'top' || edge === 'bottom') {
    const len = Math.min(opts.handleLen ?? 160, b - a - 60);
    const yy = edge === 'top' ? d - inset : c + inset;
    handle(P, style, (a + b) / 2, yy, zf, false, len);
  } else {
    const len = Math.min(opts.handleLen ?? 160, d - c - 60);
    const xx = edge === 'left' ? a + inset : b - inset;
    const yc = opts.handleY !== undefined ? Math.max(c + len / 2 + 20, Math.min(d - len / 2 - 20, opts.handleY)) : (c + d) / 2;
    handle(P, style, xx, yc, zf, true, len);
  }
}

/** Opening edge of leaf i of n: pairs open from the middle, a lone last leaf opens on its left. */
function openingEdge(i: number, n: number): HandleEdge {
  if (n === 1) return 'left';
  if (i === n - 1 && n % 2 === 1) return 'left';
  return i % 2 === 0 ? 'right' : 'left';
}

/** Carcass box from boards (so open fronts and undersides look right). */
function carcass(P: Parts, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: { bottom?: boolean; top?: boolean; back?: boolean; slot?: string; t?: number } = {}) {
  const slot = o.slot ?? 'carcass';
  const t = o.t ?? PANEL;
  P.box(slot, x0, x0 + t, y0, y1, z0, z1);
  P.box(slot, x1 - t, x1, y0, y1, z0, z1);
  if (o.top !== false) P.box(slot, x0 + t, x1 - t, y1 - t, y1, z0, z1);
  if (o.bottom !== false) P.box(slot, x0 + t, x1 - t, y0, y0 + t, z0, z1);
  if (o.back !== false) P.box(slot, x0 + t, x1 - t, y0 + (o.bottom !== false ? t : 0), y1 - (o.top !== false ? t : 0), z0, z0 + 9);
}

/** A stack of n drawers in a cell (top drawer shallower, as in real kitchens). */
function drawers(P: Parts, x0: number, x1: number, y0: number, y1: number, z: number, style: HandleStyle, n = 3) {
  const H = y1 - y0;
  const heights = n === 3 ? [0.37, 0.37, 0.26] : Array.from({ length: n }, () => 1 / n);
  let y = y0;
  for (let i = 0; i < n; i++) {
    const h = H * heights[i];
    front(P, x0, x1, y, y + h, z, style, 'top', { handleLen: Math.min(300, (x1 - x0) * 0.5) });
    y += h;
  }
}

// ---------------------------------------------------------------------------------------------
// Kitchen
// ---------------------------------------------------------------------------------------------

const HOBS: Record<string, { w: number; d: number; gas: boolean; zones: [number, number, number][] }> = {
  // zones: [x, z, radius] relative to the hob centre (mm)
  'gas-2': { w: 760, d: 430, gas: true, zones: [[-190, 0, 60], [190, 0, 60]] },
  'gas-3': { w: 860, d: 500, gas: true, zones: [[-280, 30, 50], [0, -20, 70], [280, 30, 50]] },
  'induction-3': { w: 590, d: 520, gas: false, zones: [[-140, 90, 110], [-140, -110, 90], [130, 0, 140]] },
  'induction-4': { w: 770, d: 520, gas: false, zones: [[-200, 110, 95], [-200, -110, 110], [200, 110, 110], [200, -110, 95]] },
};

function hob(P: Parts, kind: string, cx: number, y: number, cz: number) {
  const h = HOBS[kind];
  if (!h) return;
  // Glass top sits proud of the counter by its 6 mm thickness (bevelled edge).
  P.rbox('appliance', cx - h.w / 2, cx + h.w / 2, y, y + 6, cz - h.d / 2, cz + h.d / 2, 2.5, 2);
  const top = y + 6;
  for (const [zx, zz, r] of h.zones) {
    const x = cx + zx;
    const z = cz - zz;
    if (h.gas) {
      // Burner: brass-coloured crown under a black enamel cap, cast-iron pan support.
      P.cyl('steel', 'y', [x, top + 4, z], r * 0.75, 8, 32);
      P.cyl('castiron', 'y', [x, top + 12, z], r * 0.62, 8, 32);
      P.cyl('castiron', 'y', [x, top + 18, z], r * 0.3, 5, 24);
      const R = r + 60;
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + Math.PI / 4;
        const c: V3 = [x + Math.cos(a) * (R * 0.62), top + 26, z + Math.sin(a) * (R * 0.62)];
        const g = new THREE.BoxGeometry(R * 0.75 * M, 7 * M, 9 * M);
        g.rotateY(-a);
        g.translate(c[0] * M, c[1] * M, c[2] * M);
        P.add('castiron', g);
        // Foot of each finger.
        P.cyl('castiron', 'y', [x + Math.cos(a) * R * 0.95, top + 13, z + Math.sin(a) * R * 0.95], 5, 26, 10);
      }
    } else {
      // Printed zone rings on the glass.
      const ring = new THREE.RingGeometry((r - 3) * M, r * M, 64);
      ring.rotateX(-Math.PI / 2);
      ring.translate(x * M, (top + 0.4) * M, z * M);
      P.add('ring', ring);
      const ring2 = new THREE.RingGeometry((r * 0.55 - 2) * M, r * 0.55 * M, 48);
      ring2.rotateX(-Math.PI / 2);
      ring2.translate(x * M, (top + 0.4) * M, z * M);
      P.add('ring', ring2);
    }
  }
  if (h.gas) {
    // Control knobs along the front edge of the glass (typical for SG built-in gas hobs).
    const n = h.zones.length;
    for (let i = 0; i < n; i++) {
      const x = cx + h.zones[i][0];
      P.cyl('steel', 'y', [x, top + 10, cz + h.d / 2 - 38], 19, 20, 24);
      P.box('steel', x - 3, x + 3, top + 20, top + 23, cz + h.d / 2 - 54, cz + h.d / 2 - 22);
    }
  } else {
    P.box('ring', cx - 60, cx + 60, top, top + 0.5, cz + h.d / 2 - 45, cz + h.d / 2 - 25);
  }
}

/** Gooseneck kitchen mixer standing on the counter at (x, y, z). */
function kitchenTap(P: Parts, x: number, y: number, z: number, reach = 210, rise = 330) {
  P.cyl('tap', 'y', [x, y + 20, z], 27, 40, 32);
  P.tube('tap', [[x, y + 30, z], [x, y + rise * 0.7, z], [x, y + rise, z + reach * 0.3], [x, y + rise * 0.9, z + reach * 0.85], [x, y + rise * 0.65, z + reach]], 12, 48);
  // Lever.
  P.cyl('tap', 'x', [x + 38, y + 70, z], 9, 50, 12);
  P.cyl('tap', 'y', [x + 20, y + 70, z], 16, 40, 16);
}

/** Built-in oven front (595 high) in a cell, door glass with a steel handle and control strip. */
function ovenFront(P: Parts, x0: number, x1: number, y0: number, y1: number, z: number) {
  const a = x0 + GAP / 2, b = x1 - GAP / 2;
  const strip = Math.min(95, (y1 - y0) * 0.16);
  P.box('steel', a, b, y1 - strip, y1 - GAP / 2, z, z + 20);
  P.box('appliance', a, b, y0 + GAP / 2, y1 - strip - 2, z, z + 22);
  // Inner window frame (slightly darker panel inset).
  P.box('black', a + 50, b - 50, y0 + 70, y1 - strip - 110, z + 22, z + 22.6);
  P.cyl('steel', 'x', [(a + b) / 2, y1 - strip - 50, z + 22 + 38], 9, (b - a) * 0.8, 16);
  for (const s of [-1, 1]) P.cyl('steel', 'z', [(a + b) / 2 + s * (b - a) * 0.36, y1 - strip - 50, z + 22 + 19], 6, 38, 12);
  // Knobs and display on the strip.
  for (const s of [-1, 1]) P.cyl('black', 'z', [(a + b) / 2 + s * (b - a) * 0.33, y1 - strip / 2, z + 26], 16, 14, 24);
  P.box('black', (a + b) / 2 - 45, (a + b) / 2 + 45, y1 - strip / 2 - 14, y1 - strip / 2 + 14, z + 20, z + 21);
}

function kitchenBase(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const pl = Math.max(0, Math.min(param<number>(b, 'plinth'), H - 200));
  const tt = Math.max(10, param<number>(b, 'topThickness'));
  const ov = Math.max(0, param<number>(b, 'overhang'));
  const style = param<HandleStyle>(b, 'handle');
  const cTop = H - tt; // underside of the counter
  const zc = D - FRONT - 2; // carcass front
  const hobKind = param<string>(b, 'hob');
  const hobAt = Math.max(0, Math.min(W, param<number>(b, 'hobAt')));
  const sink = param<string>(b, 'sink');
  const sinkAt = Math.max(0, Math.min(W, param<number>(b, 'sinkAt')));
  const sinkMount = param<string>(b, 'sinkMount');

  // Plinth recessed 60 mm behind the fronts; carcass boards behind the fronts.
  if (pl > 0) P.box('plinth', 0, W, 0, pl, 20, D - 60);
  P.box('carcass', 0, PANEL, pl, cTop, 0, zc);
  P.box('carcass', W - PANEL, W, pl, cTop, 0, zc);
  P.box('carcass', PANEL, W - PANEL, pl, pl + PANEL, 0, zc);
  P.box('carcass', PANEL, W - PANEL, pl + PANEL, cTop, 0, 9);

  // Fronts: oven under the hob takes a 600 cell; the rest split into leaves ≤ 600.
  const oven = param<boolean>(b, 'ovenUnder') && hobKind !== 'none' ? [Math.max(0, hobAt - 300), Math.min(W, hobAt + 300)] as [number, number] : null;
  const segs: [number, number][] = oven ? [[0, oven[0]], [oven[1], W]].filter(([a, c]) => c - a > 100) as [number, number][] : [[0, W]];
  const leafCount = Math.round(param<number>(b, 'leaves'));
  let leaves: [number, number][] = [];
  for (const [a, c] of segs) leaves.push(...splitLeaves(a, c, 600, segs.length === 1 ? leafCount : 0));
  leaves = leaves.filter(([a, c]) => c - a > 60);
  const drawerUnits = Math.round(param<number>(b, 'drawerUnits'));
  const sinkHalf = sink === 'double' ? 430 : sink === 'single' ? 350 : 0;
  let drawn = 0;
  const yTopFront = cTop - 1; // fronts tuck under the counter with a hair gap
  leaves.forEach(([a, c], i) => {
    const underSink = sink !== 'none' && a < sinkAt + sinkHalf && c > sinkAt - sinkHalf;
    if (drawn < drawerUnits && !underSink) {
      drawers(P, a, c, pl, yTopFront, D - FRONT, style);
      drawn++;
      return;
    }
    // Pair neighbouring single doors so they open from the middle.
    const edge = openingEdgeInRun(leaves, i);
    front(P, a, c, pl, yTopFront, D - FRONT, style, style === 'jpull' ? 'top' : edge, { handleY: yTopFront - 120, handleLen: 160 });
  });
  if (oven) {
    const oy1 = yTopFront;
    const oy0 = Math.max(pl, oy1 - 595);
    ovenFront(P, oven[0], oven[1], oy0, oy1, D - FRONT - 4);
    if (oy0 - pl > 80) front(P, oven[0], oven[1], pl, oy0, D - FRONT, style, 'top', { handleLen: 300 });
    // Oven body behind the front.
    P.box('steel', oven[0] + 5, oven[1] - 5, oy0 + 5, oy1 - 5, 40, D - FRONT - 4);
  }

  // Counter top with sink cut-outs.
  const zTop1 = D + ov;
  const shape = roundRect(0, 0, W, zTop1, 1.5);
  const szc = (zTop1 + 40) / 2;
  const bowls: { cx: number; w: number; d: number }[] = [];
  if (sink === 'single') bowls.push({ cx: sinkAt, w: 680, d: 400 });
  if (sink === 'double') bowls.push({ cx: sinkAt - 215, w: 390, d: 400 }, { cx: sinkAt + 215, w: 390, d: 400 });
  const cut = (bw: { cx: number; w: number; d: number }, grow: number) => roundRectHole(bw.cx - bw.w / 2 - grow, szc - bw.d / 2 - grow, bw.cx + bw.w / 2 + grow, szc + bw.d / 2 + grow, 30 + grow);
  if (sinkMount === 'topmount' && bowls.length) {
    // One cut-out under the rim for the whole sink.
    const x0 = Math.min(...bowls.map((q) => q.cx - q.w / 2)) - 15, x1 = Math.max(...bowls.map((q) => q.cx + q.w / 2)) + 15;
    shape.holes.push(roundRectHole(x0, szc - 215, x1, szc + 215, 40));
  } else {
    for (const q of bowls) shape.holes.push(cut(q, 3));
  }
  P.extrudeY('top', shape, cTop, tt, Math.min(2, tt / 4));
  const up = param<number>(b, 'upstand');
  if (up > 0) P.box('top', 0, W, H, H + up, 0, Math.min(20, tt));

  // Sink bowls (stainless), hung under the counter or under a top-mount rim.
  if (bowls.length) {
    const rimY = sinkMount === 'topmount' ? H + 1 : cTop;
    for (const q of bowls) bowl(P, 'sink', q.cx, szc, q.w, q.d, 25, rimY, 210, 1.2);
    if (sinkMount === 'topmount') {
      const x0 = Math.min(...bowls.map((q) => q.cx - q.w / 2)) - 40, x1 = Math.max(...bowls.map((q) => q.cx + q.w / 2)) + 40;
      const rim = roundRect(x0, szc - 240, x1, szc + 240, 45);
      for (const q of bowls) rim.holes.push(cut(q, 0));
      P.extrudeY('sink', rim, H, 1.5);
    }
    kitchenTap(P, sinkAt, H, szc - 200 - 55);
  }
  // Hob on the counter.
  if (hobKind !== 'none') hob(P, hobKind, hobAt, H, (zTop1 + 20) / 2);
}

/** Opening edge for leaf i in a run: neighbours pair up so each pair opens from its middle. */
function openingEdgeInRun(leaves: [number, number][], i: number): HandleEdge {
  return openingEdge(i, leaves.length);
}

function kitchenWall(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<HandleStyle>(b, 'handle');
  const rack = param<boolean>(b, 'dishRack');
  const zc = D - FRONT - 2;
  carcass(P, 0, W, 0, H, 0, zc, { bottom: !rack });
  // Shelf.
  P.box('carcass', PANEL, W - PANEL, H * 0.5, H * 0.5 + PANEL, 9, zc - 20);
  const lift = param<boolean>(b, 'liftUp');
  const leaves = splitLeaves(0, W, lift ? 1200 : 600, Math.round(param<number>(b, 'leaves')));
  const yb = rack ? 70 : 0;
  leaves.forEach(([a, c], i) => {
    const edge: HandleEdge = lift || style === 'jpull' ? 'bottom' : openingEdge(i, leaves.length);
    front(P, a, c, yb, H, D - FRONT, style, edge, { handleY: yb + 110, handleLen: 160 });
  });
  if (rack) {
    // Stainless dish rack: rails and rods, open underneath to drip.
    for (const y of [40, H * 0.5 - 150]) {
      P.box('frame', PANEL + 5, W - PANEL - 5, y, y + 8, 30, 40);
      P.box('frame', PANEL + 5, W - PANEL - 5, y, y + 8, zc - 40, zc - 30);
      for (let x = PANEL + 25; x < W - PANEL - 15; x += 28) P.cyl('frame', 'z', [x, y + 4, zc / 2], 2.5, zc - 60, 8);
      for (let x = PANEL + 25; x < W - PANEL - 15; x += 56) P.cyl('frame', 'y', [x, y + 70, zc / 2 + 60], 2.5, 130, 8);
    }
  }
  if (param<boolean>(b, 'led')) P.box('led', 25, W - 25, -3, 0, D - 75, D - 60);
}

function cookerHood(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  if (param<string>(b, 'style') === 'slimline') {
    const h = Math.min(H, 160);
    P.rbox('appliance', 0, W, 0, h, 0, D - 10, 4);
    // Pull-out visor with a glass trim.
    P.rbox('appliance', 2, W - 2, 0, 45, D - 60, D, 3);
    P.box('dark', 30, W - 30, -0.5, 1, 30, D - 70);
    P.cyl('led', 'y', [W * 0.3, -1, D * 0.45], 22, 1, 24);
    P.cyl('led', 'y', [W * 0.7, -1, D * 0.45], 22, 1, 24);
    return;
  }
  // Chimney hood: tapered canopy and a flue cover up to the height given.
  const canopyH = Math.min(260, H * 0.4);
  const dChim = Math.min(260, D * 0.55);
  P.extrudeX('appliance', [[0, 0], [D, 0], [D, 55], [dChim + 20, canopyH], [0, canopyH]], 0, W, 3);
  P.box('dark', 25, W - 25, -0.5, 1, 25, D - 25);
  P.cyl('led', 'y', [W * 0.3, -1, D * 0.55], 20, 1, 24);
  P.cyl('led', 'y', [W * 0.7, -1, D * 0.55], 20, 1, 24);
  const cw = Math.min(300, W * 0.4);
  if (H > canopyH + 10) P.box('appliance', W / 2 - cw / 2, W / 2 + cw / 2, canopyH, H, 0, dChim);
  // Control buttons on the front lip.
  for (let i = -1; i <= 1; i++) P.box('dark', W / 2 + i * 40 - 12, W / 2 + i * 40 + 12, 22, 34, D + 0, D + 1);
}

function kitchenTall(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const pl = param<number>(b, 'plinth');
  const style = param<HandleStyle>(b, 'handle');
  const zc = D - FRONT - 2;
  if (pl > 0) P.box('plinth', 0, W, 0, pl, 20, D - 60);
  carcass(P, 0, W, pl, H, 0, zc);
  let cells: { y0: number; y1: number; kind: 'door' | 'oven' | 'micro' }[] = [{ y0: pl, y1: H, kind: 'door' }];
  if (param<boolean>(b, 'oven')) {
    const oy0 = Math.max(pl + 200, Math.min(H - 600, param<number>(b, 'ovenAt') - b.elevation));
    const oy1 = oy0 + 595;
    const micro = param<boolean>(b, 'microwave') && oy1 + 455 < H - 150;
    cells = [{ y0: pl, y1: oy0, kind: 'door' }, { y0: oy0, y1: oy1, kind: 'oven' }];
    if (micro) cells.push({ y0: oy1, y1: oy1 + 455, kind: 'micro' });
    cells.push({ y0: micro ? oy1 + 455 : oy1, y1: H, kind: 'door' });
    P.box('steel', 20, W - 20, oy0 + 5, oy1 - 5, 40, D - FRONT - 4);
  }
  for (const c of cells) {
    if (c.y1 - c.y0 < 60) continue;
    if (c.kind === 'oven' || c.kind === 'micro') ovenFront(P, 0, W, c.y0, c.y1, D - FRONT - 4);
    else front(P, 0, W, c.y0, c.y1, D - FRONT, style, style === 'jpull' ? (c.y0 <= pl + 1 ? 'top' : 'bottom') : 'left', { handleLen: c.y1 - c.y0 > 900 ? 450 : 200, handleY: c.y0 <= pl + 1 ? c.y1 - 150 : c.y0 + 150 });
  }
}

function fridge(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const panels = param<boolean>(b, 'panels');
  const fh = Math.min(H, param<number>(b, 'fridgeHeight'));
  const style = param<HandleStyle>(b, 'handle');
  const side = panels ? PANEL : 0;
  const x0 = side + 25, x1 = W - side - 25;
  const zb = 60, zf = Math.min(D - 5, zb + 640);
  // Cabinet body with doors (stainless).
  P.rbox('appliance', x0, x1, 10, fh, zb, zf - 45, 6);
  const fs = param<string>(b, 'style');
  const dz0 = zf - 45, dz1 = zf;
  const door = (a: number, c: number, y0: number, y1: number) => P.rbox('appliance', a + 2, c - 2, y0 + 2, y1 - 2, dz0, dz1, 8);
  const bar = (x: number, y0: number, y1: number) => {
    P.cyl('steel', 'y', [x, (y0 + y1) / 2, dz1 + 35], 9, y1 - y0, 16);
    for (const y of [y0 + 15, y1 - 15]) P.cyl('steel', 'z', [x, y, dz1 + 17], 7, 35, 12);
  };
  if (fs === 'side') {
    const xm = (x0 + x1) / 2;
    door(x0, xm, 10, fh);
    door(xm, x1, 10, fh);
    bar(xm - 40, fh * 0.35, fh * 0.75);
    bar(xm + 40, fh * 0.35, fh * 0.75);
  } else if (fs === 'single') {
    door(x0, x1, 10, fh);
    bar(x0 + 45, fh * 0.4, fh * 0.8);
  } else {
    const split = fh * 0.38;
    door(x0, x1, 10, split);
    door(x0, x1, split, fh);
    bar(x0 + 45, split + 60, split + 560);
    P.cyl('steel', 'x', [(x0 + x1) / 2, split - 70, dz1 + 35], 9, (x1 - x0) * 0.6, 16);
  }
  // Housing: tall side panels and a top cabinet over the fridge.
  if (panels) {
    P.box('front', 0, PANEL, 0, H, 0, D);
    P.box('front', W - PANEL, W, 0, H, 0, D);
  }
  if (H - fh > 250) {
    const y0 = fh + 40;
    carcass(P, side, W - side, y0, H, 0, D - FRONT - 2, { slot: 'carcass' });
    front(P, side, W - side, y0, H, D - FRONT, style, 'bottom', { handleLen: 200 });
  }
}

// ---------------------------------------------------------------------------------------------
// Wardrobes and carpentry
// ---------------------------------------------------------------------------------------------

function wardrobe(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const pl = param<number>(b, 'plinth');
  const style = param<HandleStyle>(b, 'handle');
  const sliding = param<string>(b, 'doors') === 'sliding';
  const topH = Math.max(0, Math.min(H - pl - 600, param<number>(b, 'topCabinet')));
  const zc = sliding ? D - 60 : D - FRONT - 2;
  if (pl > 0) P.box('plinth', 0, W, 0, pl, 20, zc - 30);
  carcass(P, 0, W, pl, H, 0, zc);
  // Interior: shelf and hanging rod (seen through glass fronts and in cutaways).
  const yDoor = H - topH;
  P.box('carcass', PANEL, W - PANEL, yDoor - 330, yDoor - 312, 9, zc);
  P.cyl('steel', 'x', [W / 2, yDoor - 390, zc / 2], 12, W - 2 * PANEL, 16);
  if (topH > 0) P.box('carcass', 0, W, yDoor - PANEL / 2, yDoor + PANEL / 2, 0, zc);
  if (sliding) {
    const n = Math.max(2, Math.round(param<number>(b, 'leaves')) || (W <= 1900 ? 2 : 3));
    const pw = W / n;
    const lap = 25;
    for (let i = 0; i < n; i++) {
      const track = i % 2;
      const z = D - FRONT - 4 - track * 26;
      const a = Math.max(0, i * pw - (i > 0 ? lap : 0));
      const c = Math.min(W, (i + 1) * pw + (i < n - 1 ? lap : 0));
      P.box('front', a + 1, c - 1, pl + 8, yDoor - 30, z, z + FRONT);
      // Recessed vertical aluminium pull on the leading edge.
      const ex = i === 0 ? c - 1 : a + 1;
      P.box('handle', ex - 3, ex + 3, pl + 8, yDoor - 30, z - 1, z + FRONT + 2);
    }
    // Top and bottom track profiles.
    P.box('handle', 0, W, yDoor - 30, yDoor - 2, D - 60, D);
    P.box('handle', 0, W, pl, pl + 8, D - 60, D);
  } else {
    const leaves = splitLeaves(0, W, 600, Math.round(param<number>(b, 'leaves')));
    leaves.forEach(([a, c], i) => {
      const edge = openingEdge(i, leaves.length);
      front(P, a, c, pl, yDoor, D - FRONT, style, edge, { handleLen: style === 'bar' ? 400 : 300, handleY: 1050 - b.elevation });
    });
  }
  if (topH > 0) {
    const leaves = splitLeaves(0, W, 600, sliding ? 0 : Math.round(param<number>(b, 'leaves')));
    leaves.forEach(([a, c], i) => front(P, a, c, yDoor, H, D - FRONT, style === 'bar' ? 'edge' : style, style === 'jpull' ? 'bottom' : openingEdge(i, leaves.length), { handleLen: 120, handleY: yDoor + 80 }));
  }
}

function walkIn(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const nb = Math.round(param<number>(b, 'bays')) || Math.max(1, Math.ceil(W / 900));
  const bw = (W - PANEL) / nb;
  const shelves = Math.round(param<number>(b, 'shelves'));
  const rods = param<boolean>(b, 'rods');
  for (let i = 0; i <= nb; i++) P.box('carcass', i * bw, i * bw + PANEL, 0, H, 0, D);
  P.box('carcass', 0, W, H - PANEL, H, 0, D);
  P.box('carcass', 0, W, 0, 60, 0, D - 30);
  for (let i = 0; i < nb; i++) {
    const a = i * bw + PANEL, c = (i + 1) * bw;
    const hanging = rods && i % 2 === 0;
    const top = H - 330;
    P.box('carcass', a, c, top, top + PANEL, 0, D);
    if (hanging) {
      P.cyl('frame', 'x', [(a + c) / 2, top - 70, D / 2], 12, c - a, 16);
      for (let k = 0; k < shelves; k++) P.box('carcass', a, c, top + PANEL + (k + 1) * ((330 - PANEL) / (shelves + 1)), top + 2 * PANEL + (k + 1) * ((330 - PANEL) / (shelves + 1)) - PANEL, 0, D);
      P.box('carcass', a, c, 200, 200 + PANEL, 0, D); // shoe shelf
    } else {
      const n = shelves + 4;
      for (let k = 1; k < n; k++) {
        const y = 60 + (k * (top - 60)) / n;
        P.box('carcass', a, c, y, y + PANEL, 0, D);
      }
    }
  }
}

function tvConsole(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const floating = param<boolean>(b, 'floating');
  const style = param<HandleStyle>(b, 'handle');
  const niche = param<boolean>(b, 'niche') && W >= 1200;
  const pl = floating ? 0 : 80;
  if (pl) P.box('carcass', 0, W, 0, pl, 20, D - 60);
  // Top and bottom run the full depth; fronts close the bays except the niche.
  P.box('carcass', 0, W, H - PANEL, H, 0, D);
  P.box('carcass', 0, W, pl, pl + PANEL, 0, D);
  P.box('carcass', 0, PANEL, pl + PANEL, H - PANEL, 0, D);
  P.box('carcass', W - PANEL, W, pl + PANEL, H - PANEL, 0, D);
  P.box('carcass', PANEL, W - PANEL, pl + PANEL, H - PANEL, 0, 9);
  const n0 = niche ? W / 2 - 300 : W, n1 = niche ? W / 2 + 300 : W;
  if (niche) {
    P.box('carcass', n0 - PANEL / 2, n0 + PANEL / 2, pl + PANEL, H - PANEL, 0, D);
    P.box('carcass', n1 - PANEL / 2, n1 + PANEL / 2, pl + PANEL, H - PANEL, 0, D);
  }
  const segs: [number, number][] = niche ? [[PANEL, n0 - PANEL / 2], [n1 + PANEL / 2, W - PANEL]] : [[PANEL, W - PANEL]];
  const count = Math.round(param<number>(b, 'leaves'));
  for (const [a, c] of segs) {
    const leaves = splitLeaves(a, c, 600, niche ? 0 : count);
    leaves.forEach(([x0, x1]) => front(P, x0, x1, pl + PANEL, H - PANEL, D - FRONT, style, 'top', { handleLen: 200 }));
  }

}

function shelving(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const n = Math.max(1, Math.round(param<number>(b, 'shelves')));
  const t = param<number>(b, 'thickness');
  const sides = param<boolean>(b, 'sides');
  const x0 = sides ? t : 0, x1 = sides ? W - t : W;
  if (sides) {
    P.box('carcass', 0, t, 0, H, 0, D);
    P.box('carcass', W - t, W, 0, H, 0, D);
  }
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? 0 : (i * (H - t)) / (n - 1);
    P.box('carcass', x0, x1, y, y + t, 0, D);
  }
}

function shoeCabinet(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const style = param<HandleStyle>(b, 'handle');
  const topT = 20;
  const zc = D - FRONT - 2;
  carcass(P, 0, W, 0, H - topT, 0, zc);
  for (let k = 1; k <= 3; k++) P.box('carcass', PANEL, W - PANEL, (k * (H - topT)) / 4, (k * (H - topT)) / 4 + PANEL, 9, zc - 10);
  P.box('top', 0, W, H - topT, H, 0, D + 10);
  const leaves = splitLeaves(0, W, 450, Math.round(param<number>(b, 'leaves')));
  leaves.forEach(([a, c], i) => front(P, a, c, 0, H - topT - 1, D - FRONT, style, style === 'jpull' ? 'top' : openingEdge(i, leaves.length), { handleY: H - topT - 150, handleLen: 160 }));
}

function desk(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const t = param<number>(b, 'thickness');
  const style = param<HandleStyle>(b, 'handle');
  const ped = param<boolean>(b, 'pedestal');
  const floating = param<string>(b, 'support') === 'floating';
  P.box('top', 0, W, H - t, H, 0, D);
  if (ped) {
    const pw = 420;
    const y0 = floating ? H - t - 160 : 0;
    carcass(P, 0, pw, y0, H - t, 0, D - FRONT - 2, { top: false });
    if (floating) front(P, 0, pw, y0, H - t, D - FRONT, style, 'top', { handleLen: 160 });
    else drawers(P, 0, pw, 0, H - t, D - FRONT, style);
  }
  if (!floating) {
    P.box('top', W - 25, W, 0, H - t, 0, D);
    if (!ped) P.box('top', 0, 25, 0, H - t, 0, D);
    // Modesty panel.
    P.box('carcass', ped ? 420 : 25, W - 25, H - t - 300, H - t, 40, 58);
  } else {
    P.box('carcass', ped ? 420 : 0, W, H - t - 40, H - t, 0, 40); // wall cleat
  }
}

function platformBed(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const zc = D - FRONT - 2;
  P.box('carcass', 0, W, 0, 60, 30, zc - 40);
  carcass(P, 0, W, 60, H, 0, zc, { bottom: false });
  if (param<boolean>(b, 'drawers')) {
    splitLeaves(0, W, 800).forEach(([a, c]) => front(P, a, c, 60, H, D - FRONT, 'jpull', 'top'));
  } else P.box('front', 0, W, 60, H, zc, D);
  const hb = param<number>(b, 'headboard');
  if (hb > 0) P.box('front', 0, W, H, H + hb, 0, 60);
  if (param<boolean>(b, 'mattress')) P.rbox('cushion', 30, W - 30, H, H + 230, (hb > 0 ? 60 : 0) + 20, D - 30, 45, 4);
}

function baySeat(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const topT = 25;
  const zc = D - FRONT - 2;
  P.box('carcass', 0, W, 0, 60, 20, zc - 40);
  carcass(P, 0, W, 60, H - topT, 0, zc, { bottom: false, top: false });
  if (param<boolean>(b, 'drawers')) splitLeaves(0, W, 800).forEach(([a, c]) => front(P, a, c, 60, H - topT - 1, D - FRONT, 'jpull', 'top'));
  else P.box('front', 0, W, 60, H - topT, zc, D);
  P.box('top', 0, W, H - topT, H, 0, D + 15);
  if (param<boolean>(b, 'cushion')) P.rbox('cushion', 10, W - 10, H, H + 70, 10, D - 10, 25, 3);
}

// ---------------------------------------------------------------------------------------------
// Bathroom
// ---------------------------------------------------------------------------------------------

/** Deck-mounted basin mixer at (x, y, z) with the spout reaching forward. */
function basinTap(P: Parts, x: number, y: number, z: number, tall: boolean) {
  const h = tall ? 280 : 150;
  P.cyl('tap', 'y', [x, y + 15, z], 24, 30, 32);
  P.cyl('tap', 'y', [x, y + h / 2, z], 17, h, 24);
  P.tube('tap', [[x, y + h - 15, z], [x, y + h + 5, z + 40], [x, y + h - 10, z + 120]], 11, 24);
  P.box('tap', x - 6, x + 6, y + h - 5, y + h + 5, z - 70, z - 5);
}

/** Oval or rounded-rectangle ceramic basin, open top, rim at yTop. */
function ceramicBasin(P: Parts, cx: number, cz: number, w: number, d: number, yTop: number, depth: number) {
  // Lathe-turned bowl, scaled to an oval: outer wall, rounded rim, inner wall down to the waste.
  const R = 100;
  const prof: [number, number][] = [
    [0, 0], [R * 0.55, 0], [R * 0.82, depth * 0.18], [R * 0.97, depth * 0.55], [R, depth * 0.92],
    [R * 0.985, depth], [R * 0.93, depth * 1.0], [R * 0.9, depth * 0.92], [R * 0.86, depth * 0.55], [R * 0.7, depth * 0.22],
    [R * 0.45, depth * 0.12], [0, depth * 0.1],
  ];
  P.lathe('ceramic', prof, cx, yTop - depth, cz, w / (2 * R), d / (2 * R), 64);
  P.cyl('tap', 'y', [cx, yTop - depth * 0.9 + 1, cz], 18, 2, 24);
}

function vanity(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const tt = param<number>(b, 'topThickness');
  const style = param<HandleStyle>(b, 'handle');
  const basin = param<string>(b, 'basin');
  const bx = param<number>(b, 'basinAt') || W / 2;
  const cTop = H - tt;
  const zc = D - FRONT - 2;
  carcass(P, 0, W, 0, cTop, 0, zc, { top: false });
  if (param<string>(b, 'fronts') === 'drawers') {
    front(P, 0, W, 0, cTop * 0.45, D - FRONT, style, 'top', { handleLen: 200 });
    front(P, 0, W, cTop * 0.45, cTop - 1, D - FRONT, style, 'top', { handleLen: 200 });
  } else {
    const leaves = splitLeaves(0, W, 600);
    leaves.forEach(([a, c], i) => front(P, a, c, 0, cTop - 1, D - FRONT, style, style === 'jpull' ? 'top' : openingEdge(i, leaves.length)));
  }
  const zTop1 = D + 10;
  const shape = roundRect(0, 0, W, zTop1, 1.5);
  const bw = Math.min(520, W - 120), bd = Math.min(380, D - 80);
  const bz = (zTop1 + 40) / 2 + 10;
  if (basin === 'undermount') shape.holes.push(roundRectHole(bx - bw / 2 + 20, bz - bd / 2 + 20, bx + bw / 2 - 20, bz + bd / 2 - 20, 60));
  P.extrudeY('top', shape, cTop, tt, 1.5);
  if (basin === 'vessel') {
    ceramicBasin(P, bx, bz, bw, bd, H + 130, 130);
    basinTap(P, bx, H, bz - bd / 2 - 45, true);
  } else if (basin === 'undermount') {
    ceramicBasin(P, bx, bz, bw - 30, bd - 30, cTop + 2, 160);
    basinTap(P, bx, H, bz - bd / 2 - 15, false);
  }
}

function mirrorCabinet(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const zc = D - 18;
  carcass(P, 0, W, 0, H, 0, zc);
  P.box('carcass', PANEL, W - PANEL, H / 2, H / 2 + 6, 9, zc - 10);
  const leaves = splitLeaves(0, W, 600, Math.round(param<number>(b, 'leaves')));
  for (const [a, c] of leaves) P.box('mirror', a + 1.5, c - 1.5, 1.5, H - 1.5, zc, D);
  if (param<boolean>(b, 'led')) P.box('led', 20, W - 20, -3, 0, D - 45, D - 30);
}

function mirror(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  if (param<string>(b, 'shape') === 'round') {
    const r = Math.min(W, H) / 2;
    const sh = roundRect(0, 0, W, H, r);
    P.extrudeZ('frame', sh, 0, Math.max(4, D - 6), 1);
    const inner = roundRect(8, 8, W - 8, H - 8, r - 8);
    P.extrudeZ('mirror', inner, Math.max(4, D - 6), 6);
  } else {
    P.box('frame', 0, W, 0, H, 0, Math.max(4, D - 6));
    P.box('mirror', 10, W - 10, 10, H - 10, Math.max(4, D - 6), D);
  }
}

function wc(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const floor = param<string>(b, 'type') === 'floor';
  const cx = W / 2;
  const back = floor ? 190 : 120; // depth of the rear part (cistern / wall bracket)
  const L = D - back + 70; // bowl length (overlaps the back block)
  const cz = D - L / 2;
  if (floor) {
    const prof: [number, number][] = [[0, 0], [0.5, 0], [0.56, 0.2], [0.7, 0.45], [0.9, 0.7], [0.99, 0.88], [1, 0.96], [0.96, 1], [0, 1]];
    P.lathe('ceramic', prof.map(([r, y]) => [r * 100, y * H] as [number, number]), cx, 0, cz, W / 200, L / 200, 64);
    P.rbox('ceramic', cx - W * 0.33, cx + W * 0.33, 0, H - 10, 40, back + 60, 30);
    // Close-coupled cistern with a dual-flush button.
    const cy0 = H + 20;
    P.rbox('ceramic', cx - 185, cx + 185, cy0, cy0 + 370, 10, back, 18, 4);
    P.rbox('ceramic', cx - 192, cx + 192, cy0 + 370, cy0 + 392, 5, back + 8, 8, 3);
    P.cyl('frame', 'y', [cx, cy0 + 394, (back + 10) / 2], 22, 4, 32);
  } else {
    const prof: [number, number][] = [[0, 0], [0.5, 0], [0.75, 0.1], [0.9, 0.3], [0.98, 0.6], [1, 0.9], [0.97, 1], [0, 1]];
    const y0 = 70;
    P.lathe('ceramic', prof.map(([r, y]) => [r * 100, y * (H - y0)] as [number, number]), cx, y0, cz, W / 200, L / 200, 64);
    // Wall-hung back: a tapered block meeting the wall.
    P.rbox('ceramic', cx - W * 0.4, cx + W * 0.4, y0 + 60, H - 5, 0, back + 60, 35);
    // Concealed cistern flush plate on the wall.
    const fy = param<number>(b, 'flushAt') - b.elevation;
    P.rbox('frame', cx - 123, cx + 123, fy - 82, fy + 82, -1, 9, 3, 2);
    P.rbox('frame', cx - 70, cx - 4, fy - 55, fy + 55, 8, 12, 2, 2);
    P.rbox('frame', cx + 4, cx + 70, fy - 55, fy + 55, 8, 12, 2, 2);
  }
  // Seat and closed lid (soft-close), slim oval with bevelled edges.
  const lid = new THREE.Shape();
  lid.absellipse(cx * M, cz * M, (W / 2 + 4) * M, (L / 2 + 2) * M, 0, Math.PI * 2, false, 0);
  P.extrudeY('ceramic', lid, H, 22, 5);
  const lid2 = new THREE.Shape();
  lid2.absellipse(cx * M, (cz - 6) * M, (W / 2 - 4) * M, (L / 2 - 8) * M, 0, Math.PI * 2, false, 0);
  P.extrudeY('ceramic', lid2, H + 22, 18, 6);
  // Hinge block.
  P.rbox('frame', cx - 60, cx + 60, H + 2, H + 30, back - 30, back + 10, 6);
}

function basin(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const cx = W / 2;
  // Ceramic body: back ledge for the tap, oval bowl in front.
  const lip = 160;
  P.rbox('ceramic', 0, W, H - lip, H, 0, 90, 20);
  ceramicBasin(P, cx, D / 2 + 30, W, D - 60, H, lip);
  basinTap(P, cx, H, 50, false);
  if (param<string>(b, 'type') === 'pedestal') {
    P.lathe('ceramic', [[0, 0], [110, 0], [95, 40], [75, 300], [80, H - lip - 120], [130, H - lip - 20], [0, H - lip - 20]], cx, 0, D * 0.45, 1, 0.8, 48);
  } else {
    // Bottle trap and wall waste.
    P.cyl('tap', 'y', [cx, H - lip - 120, D * 0.5], 16, 220, 16);
    P.cyl('tap', 'z', [cx, H - lip - 230, D * 0.25], 16, D * 0.5, 16);
  }
}

function shower(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const layout = param<string>(b, 'layout');
  const door = param<string>(b, 'door');
  const t = param<number>(b, 'glass');
  const zg = D - t / 2;
  const gy0 = 8; // gap above the floor
  const pane = (x0: number, x1: number, z: number, y1 = H) => P.box('glass', x0, x1, gy0, y1, z - t / 2, z + t / 2);
  const sidePane = (z0: number, z1: number, x: number) => P.box('glass', x - t / 2, x + t / 2, gy0, H, z0, z1);
  const channel = (x: number, z0: number, z1: number) => P.box('frame', x - 10, x + 10, gy0, H, z0, z1);
  const hinge = (x: number, y: number, z: number) => P.rbox('frame', x - 30, x + 30, y - 35, y + 35, z - t / 2 - 8, z + t / 2 + 8, 4);
  const pull = (x: number, z: number) => {
    P.cyl('frame', 'y', [x, 1050, z + t / 2 + 45], 10, 450, 16);
    P.cyl('frame', 'y', [x, 1050, z - t / 2 - 45], 10, 450, 16);
    for (const y of [870, 1230]) P.cyl('frame', 'z', [x, y, z], 6, t + 90, 12);
  };
  if (layout !== 'none') {
    const corner = layout === 'corner';
    const xEnd = corner ? W - t / 2 : W;
    if (door === 'sliding') {
      const half = xEnd / 2;
      P.box('glass', 0, half + 40, gy0, H - 40, zg - t - 22, zg - 22);
      P.box('glass', half - 40, xEnd, gy0, H - 40, zg - t / 2, zg + t / 2);
      P.box('frame', 0, xEnd, H - 40, H, zg - t - 30, zg + t / 2 + 6);
      for (const x of [60, half - 20]) P.rbox('frame', x - 20, x + 20, H - 70, H - 40, zg - t - 26, zg - 18, 4);
      for (const x of [half, xEnd - 60]) P.rbox('frame', x - 20, x + 20, H - 70, H - 40, zg - t / 2 - 4, zg + t / 2 + 4, 4);
      P.cyl('frame', 'y', [half - 40 + 50, 1050, zg + t / 2 + 35], 10, 400, 16);
      channel(5, zg - t - 30, zg + t / 2 + 6);
    } else if (door === 'swing') {
      const dw = Math.min(750, xEnd * 0.55);
      const xd = xEnd - dw;
      pane(0, xd - 3, zg);
      pane(xd + 3, xEnd - (corner ? 3 : 6), zg);
      channel(5, zg - t / 2 - 5, zg + t / 2 + 5);
      if (!corner) channel(W - 5, zg - t / 2 - 5, zg + t / 2 + 5);
      hinge(xd, 300, zg);
      hinge(xd, H - 300, zg);
      pull(xEnd - 80, zg);
    } else {
      // Fixed walk-in panel with a stabiliser bar to the back wall.
      const pw = corner ? xEnd : Math.min(xEnd, Math.max(700, xEnd * 0.7));
      pane(0, pw, zg);
      channel(5, zg - t / 2 - 5, zg + t / 2 + 5);
      P.cyl('frame', 'z', [pw - 40, H - 20, zg / 2], 9, zg, 16);
      P.box('frame', pw - 50, pw - 30, H - 35, H - 5, zg - t / 2 - 3, zg + t / 2 + 3);
    }
    if (corner) {
      sidePane(0, D - t, W - t / 2);
      P.box('frame', W - t / 2 - 10, W - t / 2 + 10, gy0, H, 0, 15);
    }
  }
  // Thermostatic bar mixer, riser rail, overhead arm and rain head on the back wall.
  if (param<boolean>(b, 'mixer')) {
    const mx = param<number>(b, 'mixerAt') || W / 2;
    const my = 1100 - b.elevation;
    P.cyl('tap', 'x', [mx, my, 55], 30, 300, 32);
    for (const s of [-1, 1]) {
      P.cyl('tap', 'x', [mx + s * 165, my, 55], 33, 36, 32);
      P.cyl('tap', 'z', [mx + s * 120, my, 25], 13, 50, 16);
    }
    const ry = 2050 - b.elevation;
    P.cyl('tap', 'y', [mx, (my + ry) / 2 + 15, 55], 11, ry - my - 30, 16);
    P.cyl('tap', 'z', [mx, ry + 100, 30], 18, 60, 24); // wall flange
    P.tube('tap', [[mx, my + 30, 55], [mx, ry, 55], [mx, ry + 100, 60], [mx, ry + 110, 200], [mx, ry + 110, 330]], 10, 48);
    const rs = param<number>(b, 'rainHead');
    P.rbox('tap', mx - rs / 2, mx + rs / 2, ry + 95 - 10, ry + 95 + 3, 330 - rs / 2, 330 + rs / 2, 3, 2);
    P.box('dark', mx - rs / 2 + 25, mx + rs / 2 - 25, ry + 95 - 10.5, ry + 95 - 9.5, 330 - rs / 2 + 25, 330 + rs / 2 - 25);
    // Hand shower parked on the riser.
    P.cyl('tap', 'y', [mx + 45, my + 520, 70], 15, 200, 16, 22);
    P.cyl('tap', 'y', [mx + 45, my + 640, 70], 40, 18, 24);
  }
  const drain = param<string>(b, 'drain');
  if (drain === 'linear') {
    P.box('steel', 120, W - 120, -1, 1.5, 70, 140);
    P.box('dark', 140, W - 140, -1, 1.7, 100, 110);
  } else if (drain === 'trap') {
    P.box('steel', W / 2 - 75, W / 2 + 75, -1, 1.5, D / 2 - 75, D / 2 + 75);
    for (let k = -2; k <= 2; k++) P.box('dark', W / 2 - 55, W / 2 + 55, -1, 1.7, D / 2 + k * 22 - 4, D / 2 + k * 22 + 4);
  }
}

function bathtub(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  // Apron / tiled base and the acrylic tub with a rolled rim.
  P.box('carcass', 0, W, 0, H - 30, 0, D);
  const outer = roundRect(0, 0, W, D, 20);
  const iw = W - 140, id = D - 150;
  outer.holes.push(roundRectHole(70, 80, 70 + iw, 80 + id, 150));
  P.extrudeY('ceramic', outer, H - 30, 30, 6);
  bowl(P, 'ceramic', 70 + iw / 2, 80 + id / 2, iw, id, 150, H - 25, 400, 6, false);
  if (param<boolean>(b, 'filler')) {
    // Wall-mounted spout and mixer over the tub end.
    const x = 300;
    P.tube('tap', [[x, H + 220, 0], [x, H + 225, 90], [x, H + 195, 170]], 13, 24);
    P.cyl('tap', 'z', [x, H + 220, 5], 30, 10, 32);
    P.cyl('tap', 'z', [x + 170, H + 220, 25], 26, 50, 32);
    P.cyl('tap', 'z', [x + 170, H + 220, 5], 35, 10, 32);
  }
}

function towelRail(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth;
  const style = param<string>(b, 'style');
  if (style === 'ladder') {
    const H = Math.max(b.height, 600);
    for (const x of [15, W - 15]) P.cyl('tap', 'y', [x, H / 2, D - 20], 14, H, 16);
    for (let y = 60; y < H - 20; y += 90) P.cyl('tap', 'x', [W / 2, y, D - 20], 9, W - 30, 16);
    for (const x of [15, W - 15]) for (const y of [80, H - 80]) P.cyl('tap', 'z', [x, y, (D - 20) / 2], 8, D - 20, 12);
    return;
  }
  const bars = style === 'double' ? [D - 15, D - 50] : [D - 15];
  for (const x of [20, W - 20]) {
    P.cyl('tap', 'z', [x, 20, 3], 26, 6, 32);
    P.cyl('tap', 'z', [x, 20, D / 2], 10, D, 16);
  }
  for (const z of bars) P.cyl('tap', 'x', [W / 2, 20, z], 10, W - 10, 16);
}

function floorTrap(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth;
  P.box('tap', 0, W, -1, 1.5, 0, D);
  const linear = param<string>(b, 'style') === 'linear';
  if (linear) P.box('dark', 15, W - 15, -1, 1.7, D / 2 - 5, D / 2 + 5);
  else for (let k = -2; k <= 2; k++) P.box('dark', 20, W - 20, -1, 1.7, D / 2 + k * (D / 7) - 4, D / 2 + k * (D / 7) + 4);
}

// ---------------------------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------------------------

function aircon(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  // Fan-coil casing: flat back, flat top, curved front sweeping down to the air outlet.
  const prof: [number, number][] = [];
  prof.push([0, 40], [0, H], [D - 35, H]);
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    prof.push([D - 35 + Math.sin(a) * 35, H - 35 + Math.cos(a) * 35]);
  }
  prof.push([D, 120]);
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    prof.push([D - 70 + Math.cos(a) * 70, 120 - Math.sin(a) * 80]);
  }
  prof.push([D - 150, 40]);
  P.extrudeX('body', prof, 0, W, 8);
  // Outlet slot, louvre flap and a small display.
  P.box('dark', 30, W - 30, 34, 42, 40, D - 80);
  const flap = new THREE.BoxGeometry((W - 70) * M, 5 * M, 75 * M);
  flap.rotateX(0.5);
  flap.translate((W / 2) * M, 30 * M, (D - 110) * M);
  P.add('body', flap);
  P.box('dark', W - 160, W - 90, 150, 165, D - 0.5, D + 0.5);
  P.box('led', W - 150, W - 140, 155, 160, D + 0.5, D + 1);
}

function waterHeater(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  if (param<string>(b, 'type') === 'instant') {
    P.rbox('body', 0, W, 0, H, 0, D, 12);
    P.box('dark', W / 2 - 40, W / 2 + 40, H * 0.62, H * 0.62 + 35, D - 0.5, D + 0.5);
    P.cyl('body', 'z', [W / 2, H * 0.4, D], 18, 16, 24);
    for (const x of [W * 0.3, W * 0.7]) P.cyl('steel', 'y', [x, -40, D / 2], 8, 80, 12);
    return;
  }
  // Horizontal storage cylinder hung near the ceiling on two straps.
  const r = Math.min(D, H) / 2 - 5;
  const cy = H - r - 5, cz = D - r - 5;
  P.cyl('body', 'x', [W / 2, cy, cz], r, W - 2 * r * 0.35, 48);
  for (const s of [-1, 1]) {
    const cap = new THREE.SphereGeometry(r * M, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.35, 1);
    cap.rotateZ(-s * Math.PI / 2);
    cap.translate((W / 2 + s * (W / 2 - r * 0.35)) * M, cy * M, cz * M);
    P.add('body', cap);
  }
  for (const x of [W * 0.25, W * 0.75]) {
    P.box('dark', x - 15, x + 15, cy, H, 0, 8);
    P.box('dark', x - 15, x + 15, H - 8, H, 0, cz);
  }
  for (const x of [W * 0.35, W * 0.65]) P.cyl('steel', 'y', [x, cy - r - 60, cz], 9, 120, 12);
}

/** Front-load washer or dryer: white casing, control strip, round porthole door. */
function washerUnit(P: Parts, W: number, D: number, y0: number, H: number, dryer: boolean) {
  P.rbox('body', 2, W - 2, y0, y0 + H, 0, D - 2, 10);
  const top = y0 + H;
  // Control strip: a dark display and a dial.
  P.box('dark', W * 0.45, W * 0.72, top - 95, top - 55, D - 2.5, D - 1.5);
  P.cyl('body', 'z', [W * 0.25, top - 75, D], 28, 18, 32);
  P.box('dark', 20, W - 20, top - 125, top - 122, D - 2.5, D - 1.5);
  // Porthole door: chrome-look ring, glass, dark seal behind.
  const r = Math.min(W * 0.36, (H - 150) * 0.4);
  const cy = y0 + (H - 130) * 0.5;
  const ring = new THREE.TorusGeometry(r * M, 22 * M, 16, 48);
  ring.translate((W / 2) * M, cy * M, (D + 6) * M);
  P.add('body', ring);
  P.cyl('dark', 'z', [W / 2, cy, D - 2], r - 5, 6, 48);
  P.cyl('glass', 'z', [W / 2, cy, D + 4], r - 12, 10, 48);
  if (dryer) P.box('dark', W / 2 - r * 0.6, W / 2 + r * 0.6, y0 + 25, y0 + 45, D - 2.5, D - 1.5); // lint filter slot
}

/**
 * The rubbish shaft of an HDB flat: a plain concrete shaft from floor to ceiling, with the steel
 * hopper (a bottom-hinged flap in a frame) on the face it is used from.
 */
function refuseChute(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  P.box('carcass', 0, W, 0, H, 0, D);
  const side = param<string>(b, 'hopper');
  if (side === 'none') return;
  const span = side === 'front' ? W : D;
  const hw = Math.min(param<number>(b, 'hopperWidth'), span - 60);
  const hh = param<number>(b, 'hopperHeight');
  const y0 = Math.min(param<number>(b, 'hopperAt'), H - hh - 40);
  if (hw < 100 || y0 < 0) return; // cut away below the hopper, or a shaft too narrow for one
  const a0 = (span - hw) / 2, a1 = a0 + hw;
  // A box that stands `out0..out1` proud of the hopper's face, spanning a0..a1 along that face.
  const proud = (slot: string, p0: number, p1: number, yb: number, yt: number, out0: number, out1: number, r = 0) => {
    const put = (x0: number, x1: number, z0: number, z1: number) => (r > 0 ? P.rbox(slot, x0, x1, yb, yt, z0, z1, r) : P.box(slot, x0, x1, yb, yt, z0, z1));
    if (side === 'front') put(p0, p1, D + out0, D + out1);
    else if (side === 'left') put(-out1, -out0, p0, p1);
    else put(W + out0, W + out1, p0, p1);
  };
  proud('appliance', a0 - 25, a1 + 25, y0 - 25, y0 + hh + 25, 0, 10); // frame
  proud('appliance', a0, a1, y0, y0 + hh, 10, 24, 5); // flap
  proud('dark', a0 + 4, a1 - 4, y0 + hh - 3, y0 + hh, 9, 11); // the gap it opens at
  const mid = (a0 + a1) / 2, grip = Math.min(90, hw * 0.3);
  proud('appliance', mid - grip, mid + grip, y0 + hh - 62, y0 + hh - 46, 24, 52, 6); // pull handle
}

function washer(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const type = param<string>(b, 'type');
  if (type === 'stack') {
    const h = H / 2;
    washerUnit(P, W, D, 0, h - 5, false);
    P.box('dark', 10, W - 10, h - 5, h + 5, 20, D - 40); // stacking kit
    washerUnit(P, W, D, h + 5, H - h - 5, true);
    return;
  }
  washerUnit(P, W, D, 0, H, type === 'dryer');
}

function drawerUnit(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const pl = Math.min(param<number>(b, 'plinth'), H - 100);
  const style = param<HandleStyle>(b, 'handle');
  const cols = Math.max(1, Math.round(param<number>(b, 'columns')));
  const n = Math.max(1, Math.round(param<number>(b, 'drawers')));
  const zc = D - FRONT - 2;
  if (pl > 0) P.box('plinth', 0, W, 0, pl, 20, zc - 30);
  carcass(P, 0, W, pl, H, 0, zc);
  const cw = W / cols;
  for (let i = 0; i < cols; i++) drawers(P, i * cw, (i + 1) * cw, pl, H, D - FRONT, style === 'jpull' ? 'jpull' : style, n);
}

/** The user's own cabinet: any size, with doors, drawers, glass doors, open shelves or a plain block. */
function customCabinet(P: Parts, b: BuiltIn) {
  const W = b.width, D = b.depth, H = b.height;
  const fronts = param<string>(b, 'fronts');
  const style = param<HandleStyle>(b, 'handle');
  const count = Math.round(param<number>(b, 'count'));
  const shelves = Math.max(0, Math.round(param<number>(b, 'shelves')));
  const pl = Math.max(0, Math.min(param<number>(b, 'plinth'), H - 60));
  if (fronts === 'panel') {
    // A solid block in the front finish: stands in for an appliance or anything not modelled.
    if (pl > 0) P.box('plinth', 0, W, 0, pl, 20, D - 30);
    P.rbox('front', 0, W, pl, H, 0, D, Math.min(6, W / 10, D / 10, (H - pl) / 10));
    return;
  }
  const open = fronts === 'open';
  const zc = open ? D : D - FRONT - 2;
  if (pl > 0) P.box('plinth', 0, W, 0, pl, 20, zc - 30);
  carcass(P, 0, W, pl, H, 0, zc);
  const inner0 = pl + PANEL, inner1 = H - PANEL;
  if (fronts !== 'drawers') {
    for (let k = 1; k <= shelves; k++) {
      const y = inner0 + (k * (inner1 - inner0)) / (shelves + 1);
      P.box('carcass', PANEL, W - PANEL, y - PANEL / 2, y + PANEL / 2, 9, zc - (open ? 0 : 10));
    }
  }
  if (open) return;
  if (fronts === 'drawers') {
    drawers(P, 0, W, pl, H, D - FRONT, style, count > 0 ? count : Math.max(1, Math.round((H - pl) / 220)));
    return;
  }
  const leaves = splitLeaves(0, W, 600, count);
  const tall = H - pl > 1200;
  leaves.forEach(([a, c], i) => {
    const edge = style === 'jpull' ? (b.elevation >= 1200 ? 'bottom' : 'top') : openingEdge(i, leaves.length);
    if (fronts === 'glass') {
      // Framed glass door: a narrow frame in the front finish around a glass panel.
      const fw = 45, g = GAP / 2, z = D - FRONT;
      P.box('front', a + g, c - g, pl + g, pl + g + fw, z, z + FRONT);
      P.box('front', a + g, c - g, H - g - fw, H - g, z, z + FRONT);
      P.box('front', a + g, a + g + fw, pl + g + fw, H - g - fw, z, z + FRONT);
      P.box('front', c - g - fw, c - g, pl + g + fw, H - g - fw, z, z + FRONT);
      P.box('glass', a + g + fw, c - g - fw, pl + g + fw, H - g - fw, z + 6, z + 10);
      if (style === 'bar' || style === 'knob') {
        const len = Math.min(tall ? 300 : 160, H - pl - 120);
        handle(P, style, edge === 'left' ? a + g + fw / 2 : c - g - fw / 2, (pl + H) / 2, z + FRONT, true, len);
      }
      return;
    }
    front(P, a, c, pl, H, D - FRONT, style, edge, { handleLen: tall ? 300 : 160, handleY: tall ? 1050 - b.elevation : undefined });
  });
}

// ---------------------------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------------------------

const BUILDERS: Partial<Record<BuiltIn['kind'], (P: Parts, b: BuiltIn) => void>> = {
  ...FURNITURE_BUILDERS, ...DECOR_BUILDERS,
  'kitchen-base': kitchenBase, 'kitchen-wall': kitchenWall, 'kitchen-tall': kitchenTall, fridge, 'cooker-hood': cookerHood,
  wardrobe, 'walk-in': walkIn, 'tv-console': tvConsole, shelving, 'refuse-chute': refuseChute, 'shoe-cabinet': shoeCabinet, desk, 'platform-bed': platformBed, 'bay-seat': baySeat,
  vanity, 'mirror-cabinet': mirrorCabinet, mirror, wc, basin, shower, bathtub, 'towel-rail': towelRail, 'floor-trap': floorTrap,
  aircon, 'water-heater': waterHeater, washer, 'drawer-unit': drawerUnit, custom: customCabinet,
};

/** Box-projected UVs in metres (local frame), so textures keep their real size on every face. */
function boxUV(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ny >= nx && ny >= nz) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else if (nx >= nz) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
    else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function prepare(g: THREE.BufferGeometry) {
  let out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  out.clearGroups();
  boxUV(out);
  out = out as THREE.BufferGeometry;
  return out;
}

export interface BuiltinBuildOptions {
  levelId: string;
  cutHeight?: number;
  onTextureReady?: () => void;
}

/** Build every built-in on a level. `floorOf` gives the finished floor level under a plan point. */
export function buildBuiltins(project: Project, opts: BuiltinBuildOptions, floorOf: (p: Vec2) => number): THREE.Group {
  const root = new THREE.Group();
  root.name = 'builtins';
  for (const b0 of Object.values(project.builtins ?? {})) {
    if (b0.levelId !== opts.levelId || b0.phase === 'demolish') continue;
    let b = b0;
    if (opts.cutHeight !== undefined) {
      // Cutaway: drop wall-hung items above the cut, clip tall ones to it.
      if (b.elevation >= opts.cutHeight) continue;
      if (b.elevation + b.height > opts.cutHeight && (b.kind === 'wardrobe' || b.kind === 'kitchen-tall' || b.kind === 'fridge' || b.kind === 'walk-in' || b.kind === 'shelving' || b.kind === 'shower' || b.kind === 'refuse-chute')) {
        b = { ...b, height: opts.cutHeight - b.elevation, params: { ...b.params, topCabinet: 0, mixer: false, fridgeHeight: Math.min(param<number>(b, 'fridgeHeight') ?? 0, opts.cutHeight - b.elevation) } };
      }
    }
    try {
      root.add(buildOne(project, b, floorOf(centreOf(b)), opts.onTextureReady));
    } catch (e) {
      console.warn('built-in failed to build', b.id, e);
    }
  }
  return root;
}

function buildOne(project: Project, b: BuiltIn, floor: number, onTextureReady?: () => void): THREE.Group {
  const g = new THREE.Group();
  g.name = `builtin:${b.id}`;
  g.position.set(b.position.x * M, (floor + b.elevation) * M, b.position.y * M);
  g.rotation.y = (-b.rotation * Math.PI) / 180;
  const P = new Parts();
  BUILDERS[b.kind]?.(P, b);
  const entry = catalogueEntry(b.kind);
  const label = b.name || entry.label;
  const lamp = lampLight(b);
  for (const [slot, geos] of P.slots) {
    const merged = mergeGeometries(geos.map(prepare), false);
    for (const x of geos) x.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    let material: THREE.Material;
    if (slot === 'art') material = artMaterial(b, merged);
    else if (slot === 'bulb') material = bulb(lamp);
    else {
      material = screenGlass(withReflections(materialFor(project, b, slot, onTextureReady)));
      const model = modelFor(project, b, slot);
      if (lamp && slot === 'shade' && model) material = glowing(material, lamp, model);
      // A patterned carpet shows its whole design once, whatever the rug's size.
      if (b.kind === 'rug' && model && surfaceKind(model) === 'persian') fitUV(merged, b.width * M, b.depth * M, swatchSizeMm('persian') * M);
    }
    const mesh = new THREE.Mesh(merged, material);
    if (material.userData.glowOf) followTextures(mesh, material as THREE.MeshPhysicalMaterial);
    trackBounce(mesh);
    const key = `builtin:${b.id}:${slot}`;
    const slotLabel = entry.slots.find((s) => s.slot === slot)?.label ?? slot;
    mesh.userData.surface = { key, kind: 'builtin', id: b.id, label: `${label} – ${slotLabel}` };
    mesh.name = key;
    mesh.castShadow = slot !== 'led' && slot !== 'glass';
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}

/** The library material showing in a slot (a finish the user chose for it, the item's own, or the default). */
function modelFor(project: Project, b: BuiltIn, slot: string): Material | undefined {
  const key = `builtin:${b.id}:${slot}`;
  const id = surfaceMaterialId(project, key) ?? b.materials[slot] ?? FIXED[slot] ?? slotDefault(b, slot);
  return project.materials[id] ?? DEFAULTS.get(id);
}

function materialFor(project: Project, b: BuiltIn, slot: string, onTextureReady?: () => void): THREE.Material {
  if (slot === 'led') return led();
  return getMaterial(modelFor(project, b, slot), onTextureReady);
}

// ---- Lamps: glowing shades and bulbs ------------------------------------------------------------
// A lamp that is switched on gives light (render/lighting.ts adds the light itself). Its shade must
// also look lit: a linen or paper shade glows from the bulb inside it, at about the luminance a real
// one has (a few hundred to a couple of thousand cd/m², many times the wall behind it).

const glowClones = new WeakMap<THREE.Material, Map<string, THREE.MeshPhysicalMaterial>>();
function glowing(m: THREE.Material, lamp: LampLight, model: Material): THREE.Material {
  const p = m as THREE.MeshPhysicalMaterial;
  if (!p.isMeshPhysicalMaterial || model.metalness > 0.5 || p.userData.isGlass) return m;
  const key = `${lamp.cct}:${Math.round(lamp.lumens / 50)}`;
  let byKey = glowClones.get(m);
  if (!byKey) glowClones.set(m, (byKey = new Map()));
  let c = byKey.get(key);
  if (!c) {
    c = p.clone();
    const [r, g, bl] = lightRgb(lamp.cct, 3600);
    const tint = new THREE.Color(model.color);
    // A pale shade passes most of the light, a dark one little.
    const pass = 0.25 + 0.75 * (0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b);
    c.emissive.setRGB(r * (0.5 + 0.5 * tint.r), g * (0.5 + 0.5 * tint.g), bl * (0.5 + 0.5 * tint.b), THREE.LinearSRGBColorSpace);
    c.emissiveIntensity = Math.max(80, Math.min(2200, lamp.lumens * 0.9)) * pass;
    c.side = THREE.DoubleSide;
    c.userData = { ...p.userData, glowOf: p };
    byKey.set(key, c);
  }
  return c;
}

/** The copy's textures arrive on the original a moment after it is made; keep the copy in step. */
function followTextures(mesh: THREE.Mesh, c: THREE.MeshPhysicalMaterial) {
  const p = c.userData.glowOf as THREE.MeshPhysicalMaterial;
  mesh.onBeforeRender = () => {
    if (c.map === p.map && c.normalMap === p.normalMap) return;
    c.map = p.map;
    c.normalMap = p.normalMap;
    c.color.copy(p.color);
    c.needsUpdate = true;
  };
}

const bulbs = new Map<string, THREE.MeshStandardMaterial>();
function bulb(lamp: LampLight | null): THREE.Material {
  const key = lamp ? String(lamp.cct) : 'off';
  let m = bulbs.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.3 });
    if (lamp) {
      m.emissive.setRGB(...lightRgb(lamp.cct, 3600), THREE.LinearSRGBColorSpace);
      // Kept modest: a tiny, very bright source makes the bounce-light pass scatter sparks.
      m.emissiveIntensity = 900;
    }
    m.name = lamp ? 'Lamp bulb (on)' : 'Lamp bulb';
    bulbs.set(key, m);
  }
  return m;
}

// ---- Pictures -----------------------------------------------------------------------------------

const artCache = new Map<string, THREE.Material>();
/** The picture in a frame (or on a television), fitted to the canvas whatever its size. */
function artMaterial(b: BuiltIn, g: THREE.BufferGeometry): THREE.Material {
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const w = Math.max(0.01, bb.max.x - bb.min.x), h = Math.max(0.01, bb.max.y - bb.min.y);
  const isTv = b.kind === 'tv';
  const style = (isTv ? 'screen' : param<string>(b, 'art')) as ArtStyle;
  const seed = isTv ? 1 : param<number>(b, 'seed') ?? 1;
  const key = [b.kind, style, seed, w.toFixed(3), h.toFixed(3), bb.min.x.toFixed(3), bb.min.y.toFixed(3)].join('|');
  let m = artCache.get(key);
  if (m) return m;
  if (artCache.size > 80) {
    for (const old of artCache.values()) { (old as THREE.MeshStandardMaterial).map?.dispose(); (old as THREE.MeshStandardMaterial).emissiveMap?.dispose(); old.dispose(); }
    artCache.clear();
  }
  let tex: THREE.Texture | null = null;
  if (typeof document !== 'undefined') {
    const px = 640 / Math.max(w, h);
    tex = new THREE.CanvasTexture(paintArt(style, seed, w * px, h * px));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // UVs are in metres in the item's frame: map the canvas rectangle to the whole picture.
    tex.repeat.set(1 / w, 1 / h);
    tex.offset.set(-bb.min.x / w, -bb.min.y / h);
  }
  if (isTv) {
    const t = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.2 });
    t.emissive.setRGB(1, 1, 1);
    t.emissiveMap = tex;
    t.emissiveIntensity = 180;
    m = t;
  } else {
    m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: tex, roughness: style === 'gold' ? 0.45 : 0.9 });
  }
  m.name = isTv ? 'Television picture' : 'Artwork';
  (m as THREE.MeshStandardMaterial).shadowSide = THREE.DoubleSide;
  artCache.set(key, m);
  return m;
}

/** Stretch box-projected UVs (metres) so one texture repeat of `period` m spans w × d. */
function fitUV(g: THREE.BufferGeometry, w: number, d: number, period: number) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) / w) * period, (uv.getY(i) / d) * period);
  uv.needsUpdate = true;
}

/** The library colour of a slot in its default finish (no project): for thumbnails. */
export function slotColour(b: BuiltIn, slot: string): string {
  if (slot === 'led' || slot === 'bulb') return '#fff0cc';
  if (slot === 'art') return '#c9a383';
  const id = b.materials[slot] ?? FIXED[slot] ?? slotDefault(b, slot);
  return DEFAULTS.get(id)?.color ?? '#b9b3a8';
}

/** The shapes of one item by material slot, in its own frame (metres): for thumbnails. */
export function builtinShapes(b: BuiltIn): Map<string, THREE.BufferGeometry> {
  const P = new Parts();
  BUILDERS[b.kind]?.(P, b);
  const out = new Map<string, THREE.BufferGeometry>();
  for (const [slot, geos] of P.slots) {
    const merged = mergeGeometries(geos.map(prepare), false);
    for (const x of geos) x.dispose();
    if (merged) out.set(slot, merged);
  }
  return out;
}

// ---- Real-time reflections for metals --------------------------------------------------------
// Without an environment map the real-time view renders polished metal (taps, stainless steel,
// mirrors) almost black. Metal parts of built-ins get a soft, neutral room environment whose
// brightness follows the scene's indirect-light estimate (the ambient "bounce" light), so
// chrome and mirrors read correctly. The path tracer computes true reflections regardless.

let envTex: THREE.CanvasTexture | null = null;
function roomEnvironment() {
  if (envTex) return envTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#ffffff'); // ceiling
  grad.addColorStop(0.35, '#e6e4df');
  grad.addColorStop(0.5, '#c9c6c0'); // walls at eye level
  grad.addColorStop(0.62, '#a49f97');
  grad.addColorStop(1, '#6e6a64'); // floor
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  // A couple of soft bright openings so curved chrome shows highlights.
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(40, 34, 36, 26);
  g.fillRect(170, 38, 22, 22);
  envTex = new THREE.CanvasTexture(c);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  return envTex;
}

const envClones = new WeakMap<THREE.Material, THREE.MeshPhysicalMaterial>();
function withReflections(m: THREE.Material): THREE.Material {
  const p = m as THREE.MeshPhysicalMaterial;
  if (!p.isMeshPhysicalMaterial || p.metalness < 0.5 || p.userData.isGlass || typeof document === 'undefined') return m;
  let c = envClones.get(m);
  if (!c) {
    c = p.clone();
    c.envMap = roomEnvironment();
    c.envMapIntensity = 0;
    c.userData = { ...p.userData, envFromBounce: true };
    envClones.set(m, c);
  }
  return c;
}

const ambientCache = new WeakMap<THREE.Object3D, THREE.AmbientLight | null>();
function ambientOf(scene: THREE.Object3D): THREE.AmbientLight | null {
  if (!ambientCache.has(scene)) ambientCache.set(scene, (scene.children.find((o) => (o as THREE.AmbientLight).isAmbientLight) as THREE.AmbientLight) ?? null);
  return ambientCache.get(scene) ?? null;
}

/** Scale the environment to the room's indirect light: wall luminance ≈ ρ·E/π with ρ ≈ 0.6. */
function trackBounce(mesh: THREE.Mesh) {
  const mat = mesh.material as THREE.MeshPhysicalMaterial;
  if (!mat.userData?.envFromBounce) return;
  mesh.onBeforeRender = (_r, scene) => {
    const amb = ambientOf(scene);
    const E = amb ? amb.intensity / 0.5 : 0; // bounce = 0.5 · average illuminance
    // With a room probe the flat bounce light is off and the scene's own environment is a picture
    // of the room: the metal mirrors that, and this stand-in must step aside or it reflects black.
    const standIn = E > 0;
    if (!!mat.envMap !== standIn) {
      mat.envMap = standIn ? roomEnvironment() : null;
      mat.needsUpdate = true;
    }
    mat.envMapIntensity = standIn ? Math.max(0, (0.6 * E) / Math.PI) : 1;
  };
}

/** Shower screens are clear tempered glass (~90 % transmission), clearer than the 0.7 window default. */
const glassClones = new WeakMap<THREE.Material, THREE.Material>();
function screenGlass(m: THREE.Material): THREE.Material {
  if (!m.userData?.isGlass || m.userData.transmittance !== undefined) return m;
  let c = glassClones.get(m);
  if (!c) {
    c = m.clone();
    c.userData = { ...m.userData, transmittance: 0.9 };
    glassClones.set(m, c);
  }
  return c;
}
