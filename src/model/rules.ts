// Design checks: catches electrical and layout mistakes before they reach site. These follow
// common Singapore residential practice (SS 638 wiring, HDB/BCA guidance); they are prompts to
// confirm with your Licensed Electrical Worker (LEW), not a substitute for one.
import type { ElectricalKind, Project } from './types';
import { findFaces, roomOutline, solvePlan } from '../geometry/plan';
import { pointInPolygon } from '../geometry/vec';
import { PLATE_SIZE } from './electricalSpec';
import { checkBuiltins } from './builtinRules';

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  target?: { type: 'electrical' | 'light' | 'room' | 'wall' | 'opening' | 'builtin'; id: string };
}

const WET = /bath|toilet|wc|shower|powder/i;
const SOCKETS: ElectricalKind[] = ['socket-13a', 'socket-13a-twin', 'socket-usb', 'socket-15a', 'cooker'];
const SWITCHES: ElectricalKind[] = ['switch-1g', 'switch-2g', 'switch-3g'];

export function checkProject(project: Project, levelId: string): Issue[] {
  const issues: Issue[] = [];
  const plan = solvePlan(project, levelId);
  const faces = findFaces(project, levelId);
  const rooms = Object.values(project.rooms)
    .filter((r) => r.levelId === levelId)
    .map((r) => ({ room: r, poly: roomOutline(faces, r.seed)?.centre }))
    .filter((r): r is { room: typeof r.room; poly: NonNullable<typeof r.poly> } => !!r.poly);
  const roomAt = (p: { x: number; y: number }) => rooms.find((r) => pointInPolygon(p, r.poly))?.room;

  // Where each electrical point is, and which room it faces.
  const points = Object.values(project.electrical).filter((e) => e.levelId === levelId);
  const placed = points.map((e) => {
    const ws = e.wallId ? plan.walls.get(e.wallId) : undefined;
    if (!ws) return { e, ws: undefined, room: e.position ? roomAt(e.position) : undefined };
    const s = e.side === 'L' ? 1 : -1;
    const probe = {
      x: ws.wall.a.x + ws.dir.x * e.offset + ws.normal.x * s * (ws.wall.thickness / 2 + 40),
      y: ws.wall.a.y + ws.dir.y * e.offset + ws.normal.y * s * (ws.wall.thickness / 2 + 40),
    };
    return { e, ws, room: roomAt(probe) };
  });

  const onRc: string[] = [];
  for (const { e, ws, room } of placed) {
    const [pw, ph] = PLATE_SIZE[e.kind];
    const name = e.label || e.kind;
    const target = { type: 'electrical' as const, id: e.id };
    if (e.wallId && !ws) {
      issues.push({ id: `e-orphan-${e.id}`, severity: 'error', title: `${name}: wall missing`, detail: 'This point is attached to a wall that no longer exists. Delete it or place it again.', target });
      continue;
    }
    if (ws) {
      if (e.offset - pw / 2 < 0 || e.offset + pw / 2 > ws.length) {
        issues.push({ id: `e-off-${e.id}`, severity: 'error', title: `${name} is off the end of its wall`, detail: `The plate extends past the wall (offset ${Math.round(e.offset)} mm on a ${Math.round(ws.length)} mm wall).`, target });
      }
      for (const o of ws.openings) {
        const a0 = o.offset - o.width / 2 - 50; // allow for the architrave
        const a1 = o.offset + o.width / 2 + 50;
        const v0 = o.sill;
        const v1 = o.sill + o.height;
        if (e.offset + pw / 2 > a0 && e.offset - pw / 2 < a1 && e.elevation + ph / 2 > v0 && e.elevation - ph / 2 < v1) {
          issues.push({ id: `e-open-${e.id}-${o.id}`, severity: 'error', title: `${name} clashes with a ${o.kind}`, detail: 'The faceplate overlaps the opening or its frame. Move it along the wall.', target });
        }
      }
      if (e.elevation + ph / 2 > ws.wall.height) {
        issues.push({ id: `e-high-${e.id}`, severity: 'error', title: `${name} is above the wall`, detail: `Mounted at ${e.elevation} mm on a ${ws.wall.height} mm wall.`, target });
      }
      if (ws.wall.type === 'glass') {
        issues.push({ id: `e-glass-${e.id}`, severity: 'error', title: `${name} is on a glass wall`, detail: 'Points cannot be mounted on glass partitions.', target });
      }
      if (ws.wall.type === 'rc' && ws.wall.noHack) onRc.push(e.id);
    }
    const wet = room && WET.test(room.name);
    if (wet && SOCKETS.includes(e.kind)) {
      issues.push({ id: `e-wet-${e.id}`, severity: 'warning', title: `Socket in ${room!.name}`, detail: 'Socket outlets are generally not allowed in bathrooms (shaver supply units excepted). Move it outside or confirm with your LEW.', target });
    }
    if (wet && e.kind === 'water-heater') {
      issues.push({ id: `e-whin-${e.id}`, severity: 'warning', title: 'Water heater switch is inside the bathroom', detail: 'The water heater DP switch is normally placed outside the bathroom, next to the door.', target });
    }
    if (wet && SWITCHES.includes(e.kind)) {
      issues.push({ id: `e-swwet-${e.id}`, severity: 'warning', title: `Light switch inside ${room!.name}`, detail: 'Bathroom light switches are usually placed outside the door (or use a pull-cord).', target });
    }
    if (SWITCHES.includes(e.kind) && (e.elevation < 900 || e.elevation > 1500)) {
      issues.push({ id: `e-swh-${e.id}`, severity: 'warning', title: `${name} at ${e.elevation} mm`, detail: 'Light switches are usually 1,000–1,400 mm above the floor so they are easy to reach.', target });
    }
    if (SOCKETS.includes(e.kind) && e.elevation < 150) {
      issues.push({ id: `e-low-${e.id}`, severity: 'warning', title: `${name} very low (${e.elevation} mm)`, detail: 'Sockets lower than 150 mm are hard to reach, and risky where floors get wet.', target });
    }
    if (SWITCHES.includes(e.kind) && e.controls.length === 0) {
      issues.push({ id: `e-swnc-${e.id}`, severity: 'info', title: `${name} controls nothing`, detail: 'Link it to the lights it switches (Inspector → Controls).', target });
    }
  }

  if (onRc.length) {
    issues.push({
      id: 'e-rc', severity: 'info', title: `${onRc.length} point${onRc.length > 1 ? 's are' : ' is'} on structural RC walls`,
      detail: 'Chasing (hacking) RC walls is restricted. Expect surface trunking or feeds dropped from the ceiling for these points. Check with your LEW and the HDB/BCA rules.',
      target: { type: 'electrical', id: onRc[0] },
    });
  }

  // Overlapping plates on the same wall face.
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i].e;
      const b = placed[j].e;
      if (!a.wallId || a.wallId !== b.wallId || a.side !== b.side) continue;
      const [aw, ah] = PLATE_SIZE[a.kind];
      const [bw, bh] = PLATE_SIZE[b.kind];
      if (Math.abs(a.offset - b.offset) < (aw + bw) / 2 && Math.abs(a.elevation - b.elevation) < (ah + bh) / 2) {
        issues.push({
          id: `e-ovl-${a.id}-${b.id}`, severity: 'error', title: `${a.label || a.kind} overlaps ${b.label || b.kind}`,
          detail: 'Two faceplates occupy the same spot on this wall.', target: { type: 'electrical', id: a.id },
        });
      }
    }
  }

  // Lights without a switch; rooms without power.
  const switched = new Set(points.flatMap((e) => e.controls));
  for (const l of Object.values(project.lights)) {
    if (l.levelId !== levelId) continue;
    if (!switched.has(l.id) && l.kind !== 'lamp') {
      const room = roomAt(l.position);
      issues.push({ id: `l-nosw-${l.id}`, severity: 'info', title: `${l.name || l.kind} in ${room?.name ?? 'no room'} has no switch`, detail: 'No switch controls this light. Link one in the switch\'s Inspector.', target: { type: 'light', id: l.id } });
    }
    const room = roomAt(l.position);
    if (!room) {
      issues.push({ id: `l-out-${l.id}`, severity: 'warning', title: `${l.name || l.kind} is outside every room`, detail: 'The fitting is not inside a closed room. It may be inside a wall or outside the home.', target: { type: 'light', id: l.id } });
    } else if (l.elevation !== undefined && l.elevation > room.ceilingHeight) {
      issues.push({ id: `l-high-${l.id}`, severity: 'error', title: `${l.name || l.kind} is above the ceiling`, detail: `Mounted at ${l.elevation} mm under a ${room.ceilingHeight} mm ceiling.`, target: { type: 'light', id: l.id } });
    }
  }
  for (const { room } of rooms) {
    if (WET.test(room.name)) continue;
    const hasSocket = placed.some((p) => p.room?.id === room.id && SOCKETS.includes(p.e.kind));
    if (!hasSocket) {
      issues.push({ id: `r-nopower-${room.id}`, severity: 'info', title: `${room.name} has no power points`, detail: 'Consider where lamps, chargers, appliances and cleaning equipment will plug in.', target: { type: 'room', id: room.id } });
    }
    if (room.ceilingHeight < 2400) {
      issues.push({ id: `r-low-${room.id}`, severity: 'warning', title: `${room.name} ceiling is ${room.ceilingHeight} mm`, detail: 'Below 2,400 mm clear height feels low, and may fall short of the minimum for habitable rooms.', target: { type: 'room', id: room.id } });
    }
  }

  // Unclosed rooms: a room label whose seed is not inside any wall loop.
  for (const r of Object.values(project.rooms)) {
    if (r.levelId === levelId && !rooms.some((x) => x.room.id === r.id)) {
      issues.push({ id: `r-open-${r.id}`, severity: 'error', title: `${r.name} is not enclosed`, detail: 'Its walls do not form a closed loop, so there is no floor, ceiling or area. Join the wall ends.', target: { type: 'room', id: r.id } });
    }
  }

  issues.push(...checkBuiltins(project, levelId, plan, rooms));

  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}
