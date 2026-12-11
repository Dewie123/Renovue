// Electrical and lighting schedules for the LEW / contractor, plus the design-check issues.
// Pure functions: no DOM, no three.js.
import type { ElectricalKind, LightKind, Project } from '../model/types';
import { ELECTRICAL_PRESETS, LIGHT_PRESETS } from '../model/presets';
import { checkProject, type Issue } from '../model/rules';
import { analyseLevel, electricalRoom } from './common';

export interface PointRow {
  id: string;
  ref: string;
  roomName: string;
  kind: ElectricalKind;
  symbol: string;
  typeLabel: string;
  label: string;
  elevationMm: number;
  wallId?: string;
  side?: 'L' | 'R';
  offsetMm?: number;
  /** Lights this switch controls, as their schedule refs. */
  controls: string[];
}

export interface LightRow {
  id: string;
  ref: string;
  roomName: string;
  kind: LightKind;
  typeLabel: string;
  name: string;
  lumens: number;
  cct: number;
  cri: number;
  beamAngle: number;
  /** Strip length in metres, for linear lights. */
  lengthM?: number;
  elevationMm?: number;
  /** Refs of the switches that control this light. */
  switches: string[];
}

export interface ElectricalSchedule {
  rooms: { roomName: string; points: PointRow[] }[];
  points: PointRow[];
  counts: { kind: ElectricalKind; symbol: string; label: string; count: number }[];
  lights: LightRow[];
  lightCounts: { kind: LightKind; label: string; count: number; lumens: number }[];
  issues: Issue[];
}

const NO_ROOM = 'Unassigned';

export function computeElectrical(project: Project, levelIds?: string[]): ElectricalSchedule {
  const levels = levelIds ?? project.levels.map((l) => l.id);
  const points: PointRow[] = [];
  const lights: LightRow[] = [];
  const issues: Issue[] = [];
  const roomOrder: string[] = [];

  for (const levelId of levels) {
    const lp = analyseLevel(project, levelId);
    for (const r of lp.rooms) roomOrder.push(r.room.name);

    // Lights first so switches can refer to their refs.
    const lvLights = Object.values(project.lights)
      .filter((l) => l.levelId === levelId)
      .map((l) => ({ l, room: lp.roomAt(l.position)?.name ?? NO_ROOM }))
      .sort((a, b) => roomRank(roomOrder, a.room) - roomRank(roomOrder, b.room) || a.l.position.y - b.l.position.y || a.l.position.x - b.l.position.x);
    for (const { l, room } of lvLights) {
      lights.push({
        id: l.id, ref: `L${lights.length + 1}`, roomName: room, kind: l.kind, typeLabel: LIGHT_PRESETS[l.kind]?.label ?? l.kind,
        name: l.name, lumens: l.lumens, cct: l.cct, cri: l.cri, beamAngle: l.beamAngle, elevationMm: l.elevation, switches: [],
        lengthM: l.end ? Math.hypot(l.end.x - l.position.x, l.end.y - l.position.y) / 1000 : undefined,
      });
    }

    const lvPoints = Object.values(project.electrical)
      .filter((e) => e.levelId === levelId)
      .map((e) => ({ e, room: electricalRoom(project, lp, e)?.name ?? NO_ROOM }))
      .sort((a, b) => roomRank(roomOrder, a.room) - roomRank(roomOrder, b.room) || kindRank(a.e.kind) - kindRank(b.e.kind) || a.e.elevation - b.e.elevation);
    for (const { e, room } of lvPoints) {
      const preset = ELECTRICAL_PRESETS[e.kind];
      points.push({
        id: e.id, ref: `E${points.length + 1}`, roomName: room, kind: e.kind, symbol: preset?.symbol ?? e.kind,
        typeLabel: preset?.label ?? e.kind, label: e.label, elevationMm: e.elevation,
        wallId: e.wallId, side: e.wallId ? e.side : undefined, offsetMm: e.wallId ? Math.round(e.offset) : undefined,
        controls: [],
      });
    }
    issues.push(...checkProject(project, levelId));
  }

  // Cross-reference switches and lights.
  const lightRef = new Map(lights.map((l) => [l.id, l]));
  for (const p of points) {
    const e = project.electrical[p.id];
    for (const lid of e.controls) {
      const l = lightRef.get(lid);
      if (!l) continue;
      p.controls.push(l.ref);
      l.switches.push(p.ref);
    }
  }

  const rooms: ElectricalSchedule['rooms'] = [];
  for (const p of points) {
    let g = rooms.find((r) => r.roomName === p.roomName);
    if (!g) rooms.push((g = { roomName: p.roomName, points: [] }));
    g.points.push(p);
  }

  const counts = new Map<ElectricalKind, number>();
  for (const p of points) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
  const lc = new Map<LightKind, { count: number; lumens: number }>();
  for (const l of lights) {
    const c = lc.get(l.kind) ?? { count: 0, lumens: 0 };
    c.count++;
    c.lumens += l.lumens;
    lc.set(l.kind, c);
  }

  return {
    rooms,
    points,
    counts: [...counts].sort((a, b) => kindRank(a[0]) - kindRank(b[0]))
      .map(([kind, count]) => ({ kind, count, symbol: ELECTRICAL_PRESETS[kind]?.symbol ?? kind, label: ELECTRICAL_PRESETS[kind]?.label ?? kind })),
    lights,
    lightCounts: [...lc].map(([kind, c]) => ({ kind, label: LIGHT_PRESETS[kind]?.label ?? kind, ...c })),
    issues,
  };
}

const KIND_ORDER = Object.keys(ELECTRICAL_PRESETS) as ElectricalKind[];
const kindRank = (k: ElectricalKind) => {
  const i = KIND_ORDER.indexOf(k);
  return i < 0 ? 999 : i;
};
const roomRank = (order: string[], name: string) => {
  const i = order.indexOf(name);
  return i < 0 ? 999 : i;
};

export const sideText = (p: PointRow) => (p.wallId ? `${p.wallId} ${p.side} @ ${p.offsetMm} mm` : 'free-standing');

export function electricalCsv(s: ElectricalSchedule): (string | number | undefined)[][] {
  const rows: (string | number | undefined)[][] = [
    ['Electrical points'],
    ['Ref', 'Room', 'Symbol', 'Type', 'Label', 'Height AFFL mm', 'Wall', 'Side', 'Offset from wall start mm', 'Controls lights'],
  ];
  for (const p of s.points) {
    rows.push([p.ref, p.roomName, p.symbol, p.typeLabel, p.label, p.elevationMm, p.wallId, p.side, p.offsetMm, p.controls.join(' ')]);
  }
  rows.push([], ['Counts'], ['Symbol', 'Type', 'Qty']);
  for (const c of s.counts) rows.push([c.symbol, c.label, c.count]);
  rows.push([], ['Lights'], ['Ref', 'Room', 'Kind', 'Name', 'Lumens', 'CCT K', 'CRI', 'Beam °', 'Length m', 'Height mm', 'Switched by']);
  for (const l of s.lights) {
    rows.push([l.ref, l.roomName, l.typeLabel, l.name, l.lumens, l.cct, l.cri, l.beamAngle, l.lengthM?.toFixed(2), l.elevationMm ?? 'ceiling', l.switches.join(' ') || 'none']);
  }
  rows.push([], ['Light counts'], ['Kind', 'Qty', 'Total lumens']);
  for (const c of s.lightCounts) rows.push([c.label, c.count, c.lumens]);
  rows.push([], ['Design checks'], ['Severity', 'Issue', 'Detail']);
  for (const i of s.issues) rows.push([i.severity, i.title, i.detail]);
  rows.push([], ['Heights are to the centre of the plate above finished floor level. Confirm all electrical work with your Licensed Electrical Worker (LEW).']);
  return rows;
}
