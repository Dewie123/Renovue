// A small picture of a furniture piece for the Carpentry panel, drawn from the same shapes the 3D
// view uses (so a tile shows exactly what will be placed, in its default finishes). It is a plain
// 2D canvas, not a 3D view: the triangles are turned to a three-quarter angle, sorted back to
// front and filled with flat shading. Pictures are made one at a time when the app is idle and
// kept, so opening the panel does not stall.
import { useEffect, useState } from 'react';
import type { BuiltIn, BuiltInKind } from '../model/types';
import { builtinShapes, slotColour } from '../geometry/builtins3d';

export interface FurnitureSpec {
  kind: BuiltInKind;
  width: number;
  depth: number;
  height: number;
  elevation?: number;
  params?: Record<string, number | string | boolean>;
  materials?: Record<string, string>;
}

const PX = 144;
const cache = new Map<string, string>();
const waiting = new Map<string, ((url: string) => void)[]>();
const queue: { key: string; spec: FurnitureSpec }[] = [];
let running = false;

function asItem(spec: FurnitureSpec): BuiltIn {
  return {
    id: 'thumb', levelId: '', name: '', kind: spec.kind, position: { x: 0, y: 0 }, rotation: 0,
    width: spec.width, depth: spec.depth, height: spec.height, elevation: spec.elevation ?? 0,
    materials: spec.materials ?? {}, params: spec.params ?? {},
  } as BuiltIn;
}

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function draw(spec: FurnitureSpec): string {
  const b = asItem(spec);
  const shapes = builtinShapes(b);
  const yaw = -0.62, pitch = 0.42;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // View space: x right, y up, z towards the viewer.
  const tx = (x: number, _y: number, z: number) => x * cy + z * sy;
  const ty = (x: number, y: number, z: number) => y * cp - (-x * sy + z * cy) * sp;
  const tz = (x: number, y: number, z: number) => y * sp + (-x * sy + z * cy) * cp;
  const L = [0.35, 0.8, 0.5];
  const Ll = Math.hypot(L[0], L[1], L[2]);
  const tris: { d: number; p: number[]; c: string }[] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [slot, g] of shapes) {
    const pos = g.getAttribute('position');
    const [r, gg, bl] = hexRgb(slotColour(b, slot));
    const glass = slot === 'glass';
    const lit = slot === 'led' || slot === 'bulb';
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a = [pos.getX(i), pos.getY(i), pos.getZ(i)], c = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)], e = [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)];
      const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-12) continue;
      nx /= nl; ny /= nl; nz /= nl;
      // Faces turned away from the viewer are not seen.
      if (tz(nx, ny, nz) <= 0) continue;
      const light = lit ? 1.15 : 0.5 + 0.5 * Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / Ll);
      const p = [tx(a[0], a[1], a[2]), ty(a[0], a[1], a[2]), tx(c[0], c[1], c[2]), ty(c[0], c[1], c[2]), tx(e[0], e[1], e[2]), ty(e[0], e[1], e[2])];
      for (let k = 0; k < 6; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); }
      const col = `rgba(${Math.min(255, Math.round(r * light))},${Math.min(255, Math.round(gg * light))},${Math.min(255, Math.round(bl * light))},${glass ? 0.3 : 1})`;
      tris.push({ d: tz(a[0], a[1], a[2]) + tz(c[0], c[1], c[2]) + tz(e[0], e[1], e[2]), p, c: col });
    }
    g.dispose();
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  if (!tris.length) return canvas.toDataURL();
  const ctx = canvas.getContext('2d')!;
  const pad = 8;
  const k = (PX - 2 * pad) / Math.max(x1 - x0, y1 - y0, 1e-6);
  const ox = PX / 2 - ((x0 + x1) / 2) * k, oy = PX / 2 + ((y0 + y1) / 2) * k;
  tris.sort((a, c) => a.d - c.d);
  ctx.lineWidth = 0.6;
  ctx.lineJoin = 'round';
  for (const t of tris) {
    ctx.fillStyle = ctx.strokeStyle = t.c;
    ctx.beginPath();
    ctx.moveTo(ox + t.p[0] * k, oy - t.p[1] * k);
    ctx.lineTo(ox + t.p[2] * k, oy - t.p[3] * k);
    ctx.lineTo(ox + t.p[4] * k, oy - t.p[5] * k);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return canvas.toDataURL('image/png');
}

function pump() {
  const next = queue.shift();
  if (!next) { running = false; return; }
  let url = '';
  try { url = draw(next.spec); } catch (e) { console.warn('thumbnail failed', next.spec.kind, e); }
  cache.set(next.key, url);
  for (const fn of waiting.get(next.key) ?? []) fn(url);
  waiting.delete(next.key);
  setTimeout(pump, 0);
}

function request(key: string, spec: FurnitureSpec, done: (url: string) => void) {
  const list = waiting.get(key);
  if (list) { list.push(done); return; }
  waiting.set(key, [done]);
  queue.push({ key, spec });
  if (!running) { running = true; setTimeout(pump, 30); }
}

export function FurnitureThumb({ spec, size = 64 }: { spec: FurnitureSpec; size?: number }) {
  const key = JSON.stringify([spec.kind, spec.width, spec.depth, spec.height, spec.params ?? {}, spec.materials ?? {}]);
  const [url, setUrl] = useState<string | undefined>(() => cache.get(key));
  useEffect(() => {
    const hit = cache.get(key);
    if (hit !== undefined) { setUrl(hit); return; }
    let live = true;
    setUrl(undefined);
    request(key, spec, (u) => { if (live) setUrl(u); });
    return () => { live = false; };
    // The key holds everything in `spec` that changes the picture.
  }, [key]);
  return url
    ? <img className="furn-thumb" src={url} width={size} height={size} alt="" draggable={false} />
    : <span className="furn-thumb wait" style={{ width: size, height: size }} />;
}
