// Shared, pure helpers for the exporters: per-level plan analysis, point placement, formatting.
// No DOM and no three.js imports, so everything here runs in vitest's node environment.
import type { ElectricalPoint, Project, Room, Vec2 } from '../model/types';
import { findFaces, roomOutline, solvePlan, type PlanSolution, type RoomOutline } from '../geometry/plan';
import { add, mul, norm, perp, pointInPolygon, sub } from '../geometry/vec';

/** Same wet-room test the 3D builder and the design checks use. */
export const WET_ROOM = /bath|toilet|wc|shower|powder/i;

export interface LevelPlan {
  levelId: string;
  plan: PlanSolution;
  /** Rooms of this level whose walls close, with their detected outline. */
  rooms: { room: Room; outline: RoomOutline }[];
  /** Rooms whose seed is not inside a closed wall loop (no area). */
  openRooms: Room[];
  roomAt: (p: Vec2) => Room | undefined;
}

export function analyseLevel(project: Project, levelId: string): LevelPlan {
  const plan = solvePlan(project, levelId);
  const faces = findFaces(project, levelId);
  const rooms: LevelPlan['rooms'] = [];
  const openRooms: Room[] = [];
  for (const r of Object.values(project.rooms)) {
    if (r.levelId !== levelId) continue;
    const outline = roomOutline(faces, r.seed);
    if (outline) rooms.push({ room: r, outline });
    else openRooms.push(r);
  }
  // Smallest containing outline wins, matching roomOutline's own preference.
  const byArea = rooms.slice().sort((a, b) => a.outline.areaM2 - b.outline.areaM2);
  const roomAt = (p: Vec2) => byArea.find((r) => pointInPolygon(p, r.outline.centre))?.room;
  return { levelId, plan, rooms, openRooms, roomAt };
}

/** Material assigned to a surface in the active scheme (mirrors model/store without loading the store). */
export function surfaceMaterialId(p: Project, key: string): string | undefined {
  const scheme = p.schemes.find((s) => s.id === p.activeSchemeId) ?? p.schemes[0];
  return scheme?.surfaces[key];
}

/**
 * Plan position of an electrical point. Wall-mounted points sit just off the face they are on
 * (`standoff` mm beyond the wall surface), matching how the 2D plan draws them.
 */
export function electricalPosition(project: Project, e: ElectricalPoint, standoff = 60): Vec2 | null {
  const w = e.wallId ? project.walls[e.wallId] : undefined;
  if (w) {
    const dir = norm(sub(w.b, w.a));
    const n = perp(dir);
    const s = e.side === 'L' ? 1 : -1;
    return add(add(w.a, mul(dir, e.offset)), mul(n, s * (w.thickness / 2 + standoff)));
  }
  return e.position ?? null;
}

/** Room an electrical point serves: the room on the face it is mounted on. */
export function electricalRoom(project: Project, lp: LevelPlan, e: ElectricalPoint): Room | undefined {
  const p = electricalPosition(project, e, 40);
  return p ? lp.roomAt(p) : undefined;
}

export const round = (v: number, dp = 2) => {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};

export const fmt = (v: number, dp = 2) =>
  v.toLocaleString('en-SG', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const money = (v: number | undefined) => (v === undefined ? '' : `S$${fmt(v, 2)}`);

/** RFC 4180 CSV. Prefixed with a UTF-8 BOM so Excel reads the en-dashes and "×" correctly. */
export function toCsv(rows: (string | number | undefined | null)[][]): string {
  const cell = (v: string | number | undefined | null) => {
    if (v === undefined || v === null) return '';
    const s = typeof v === 'number' ? String(v) : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export const safeFileName = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'home';
