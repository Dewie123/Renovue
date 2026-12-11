// Design checks for built-ins: clashes with doors and windows, overlaps, walls, heights, galley
// clearance, hob under a window, wet fittings outside wet rooms. Advice, worded as prompts.
import type { BuiltIn, Opening, Project, Room, Vec2 } from './types';
import type { Issue } from './rules';
import type { PlanSolution, WallSolved } from '../geometry/plan';
import { add, dot, mul, pointInPolygon, sub } from '../geometry/vec';
import { catalogueEntry, centreOf, convexOverlap, footprint, frameOf, localToPlan, param, splitLeaves } from './builtins';

const WET = /bath|toilet|wc|shower|powder/i;
const SWING_STYLES = new Set(['swing', 'main', 'double']);
/** Clear passage kept in front of a doorway (both sides), mm. */
const PASSAGE = 300;
/** Minimum clear width between facing kitchen runs (galley), mm. */
export const GALLEY_MIN = 900;

const label = (b: BuiltIn) => b.name || catalogueEntry(b.kind).label;

/** Rectangle on one side of a wall: along [u0, u1], from `d0` to `d1` off the centreline (signed by side). */
function wallZone(ws: WallSolved, u0: number, u1: number, d0: number, d1: number): Vec2[] {
  const p = (u: number, d: number) => add(add(ws.wall.a, mul(ws.dir, u)), mul(ws.normal, d));
  return [p(u0, d0), p(u1, d0), p(u1, d1), p(u0, d1)];
}

/** Door swing quadrant (as its bounding square) and the passage zones on both sides of a doorway. */
export function doorZones(ws: WallSolved, o: Opening): { swing?: Vec2[]; passage: Vec2[][] } {
  const t = ws.wall.thickness / 2;
  const u0 = o.offset - o.width / 2, u1 = o.offset + o.width / 2;
  const s = o.flipY ? -1 : 1;
  const out: { swing?: Vec2[]; passage: Vec2[][] } = {
    passage: [wallZone(ws, u0, u1, t, t + PASSAGE), wallZone(ws, u0, u1, -t, -t - PASSAGE)],
  };
  if (o.kind === 'door' && SWING_STYLES.has(o.style)) out.swing = wallZone(ws, u0, u1, s * t, s * (t + o.width - 60));
  return out;
}

/** The zone swept by a swing wardrobe's doors (in front of it, one leaf deep). */
function frontSwingZone(b: BuiltIn): Vec2[] | null {
  if (b.kind !== 'wardrobe' || param<string>(b, 'doors') === 'sliding') return null;
  const leaves = splitLeaves(0, b.width, 600, Math.round(param<number>(b, 'leaves')));
  const leaf = leaves.length ? leaves[0][1] - leaves[0][0] : 0;
  return [localToPlan(b, 0, b.depth), localToPlan(b, b.width, b.depth), localToPlan(b, b.width, b.depth + leaf), localToPlan(b, 0, b.depth + leaf)];
}

const overlapV = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 - 1 && b0 < a1 - 1;

export function checkBuiltins(
  project: Project, levelId: string, plan: PlanSolution, rooms: { room: Room; poly: Vec2[] }[],
): Issue[] {
  const issues: Issue[] = [];
  const list = Object.values(project.builtins ?? {}).filter((b) => b.levelId === levelId && b.phase !== 'demolish');
  const roomAt = (p: Vec2) => rooms.find((r) => pointInPolygon(p, r.poly))?.room;
  const target = (b: BuiltIn) => ({ type: 'builtin' as const, id: b.id });

  for (const b of list) {
    const entry = catalogueEntry(b.kind);
    const fp = footprint(b);
    const top = b.elevation + b.height;
    const room = roomAt(centreOf(b));
    const name = label(b);

    // Doors and openings: swing and passage.
    if (b.kind !== 'floor-trap') {
      for (const ws of plan.walls.values()) {
        for (const o of ws.openings) {
          if (o.sill > 0 || b.elevation >= o.sill + o.height) continue;
          const z = doorZones(ws, o);
          if (z.swing && convexOverlap(fp, z.swing, 2)) {
            issues.push({ id: `bi-swing-${b.id}-${o.id}`, severity: 'warning', title: `${name} is in the door's swing`, detail: 'The door leaf would hit it when opened. Move it along the wall, change the door hinge or swing, or use a sliding door.', target: target(b) });
          } else if (z.passage.some((p) => convexOverlap(fp, p, 2))) {
            issues.push({ id: `bi-door-${b.id}-${o.id}`, severity: 'warning', title: `${name} narrows a doorway`, detail: `Keep about ${PASSAGE} mm clear in front of a doorway on both sides so you can walk through.`, target: target(b) });
          }
        }
      }
    }

    // Windows: a solid unit set against a window, overlapping it in height.
    if (entry.solid) {
      for (const ws of plan.walls.values()) {
        for (const o of ws.openings) {
          if (o.kind !== 'window' || !overlapV(b.elevation, top, o.sill, o.sill + o.height)) continue;
          const t = ws.wall.thickness / 2;
          const zones = [wallZone(ws, o.offset - o.width / 2, o.offset + o.width / 2, t, t + 60), wallZone(ws, o.offset - o.width / 2, o.offset + o.width / 2, -t, -t - 60)];
          if (zones.some((z) => convexOverlap(fp, z, 2))) {
            issues.push({ id: `bi-win-${b.id}-${o.id}`, severity: 'warning', title: `${name} covers part of a window`, detail: `The unit (${Math.round(b.elevation)}–${Math.round(top)} mm) overlaps the window (sill ${o.sill} mm). Lower it below the sill, shorten it, or move it.`, target: target(b) });
          }
        }
      }
    }

    // Walls: the footprint should stop at the finished wall faces.
    for (const ws of plan.walls.values()) {
      const t = ws.wall.thickness / 2;
      if (convexOverlap(fp, wallZone(ws, 0, ws.length, -t, t), 3)) {
        issues.push({ id: `bi-wall-${b.id}-${ws.wall.id}`, severity: 'warning', title: `${name} cuts into a wall`, detail: 'Its footprint extends into the wall. Snap it back against the wall face (drag it near the wall, or Inspector → Snap to wall).', target: target(b) });
        break;
      }
    }

    // Heights.
    if (room) {
      const ceiling = room.ceilingHeight - room.floorOffset;
      if (top > ceiling + 1) {
        issues.push({ id: `bi-ceil-${b.id}`, severity: 'error', title: `${name} is taller than the room`, detail: `Its top is at ${Math.round(top)} mm but the ceiling is ${Math.round(ceiling)} mm above this floor.`, target: target(b) });
      }
      if (entry.wet && !WET.test(room.name)) {
        issues.push({ id: `bi-wet-${b.id}`, severity: 'info', title: `${name} is in ${room.name}`, detail: 'Wet fittings need a waterproofed floor, a floor trap and drainage. Usually these go in a bathroom / WC.', target: target(b) });
      }
    } else {
      issues.push({ id: `bi-out-${b.id}`, severity: 'warning', title: `${name} is outside every room`, detail: 'It is not inside a closed room. It may be inside a wall or outside the home.', target: target(b) });
    }
    if (b.kind === 'kitchen-wall' && b.elevation < 1350) {
      issues.push({ id: `bi-low-${b.id}`, severity: 'warning', title: `${name} hang low (${Math.round(b.elevation)} mm)`, detail: 'Wall cabinets are usually 1,450–1,500 mm above the floor (550–600 above the counter) so you do not knock your head and can use the counter.', target: target(b) });
    }

    // Hob under a window.
    if (b.kind === 'kitchen-base' && param<string>(b, 'hob') !== 'none') {
      const hx = param<number>(b, 'hobAt');
      const hobZone = [localToPlan(b, hx - 400, -150), localToPlan(b, hx + 400, -150), localToPlan(b, hx + 400, b.depth), localToPlan(b, hx - 400, b.depth)];
      for (const ws of plan.walls.values()) {
        for (const o of ws.openings) {
          if (o.kind !== 'window') continue;
          const t = ws.wall.thickness / 2;
          if (convexOverlap(hobZone, wallZone(ws, o.offset - o.width / 2, o.offset + o.width / 2, -t - 50, t + 50), 2)) {
            issues.push({ id: `bi-hobwin-${b.id}-${o.id}`, severity: 'warning', title: 'Hob under a window', detail: 'Wind can blow out a gas flame, and curtains or blinds near the hob are a fire risk. A cooker hood cannot be fitted there either. Consider moving the hob along the run.', target: target(b) });
          }
        }
      }
    }
  }

  // Pairs: overlaps, galley clearance, wardrobe vs door swing, hood height over the hob.
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], c = list[j];
      const ea = catalogueEntry(a.kind), ec = catalogueEntry(c.kind);
      const fa = footprint(a), fc = footprint(c);
      if (ea.solid && ec.solid && overlapV(a.elevation, a.elevation + a.height, c.elevation, c.elevation + c.height) && convexOverlap(fa, fc, 3)) {
        issues.push({ id: `bi-ovl-${a.id}-${c.id}`, severity: 'warning', title: `${label(a)} overlaps ${label(c)}`, detail: 'Two built-ins occupy the same space.', target: target(a) });
      }
      if (a.kind === 'kitchen-base' && c.kind === 'kitchen-base') {
        const g = galleyGap(a, c);
        if (g !== null && g < GALLEY_MIN) {
          issues.push({ id: `bi-galley-${a.id}-${c.id}`, severity: 'warning', title: `Galley only ${Math.round(g)} mm wide`, detail: `Facing kitchen runs need at least ${GALLEY_MIN} mm (1,000–1,200 is comfortable) between counter fronts to open doors and pass.`, target: target(a) });
        }
      }
      const hood = a.kind === 'cooker-hood' ? a : c.kind === 'cooker-hood' ? c : null;
      const base = a.kind === 'kitchen-base' ? a : c.kind === 'kitchen-base' ? c : null;
      if (hood && base && convexOverlap(footprint(hood), footprint(base), 2) && hood.elevation - (base.elevation + base.height) < 600) {
        issues.push({ id: `bi-hood-${hood.id}`, severity: 'warning', title: `Cooker hood only ${Math.round(hood.elevation - base.elevation - base.height)} mm above the counter`, detail: 'Hoods are normally 650–750 mm above a gas hob (check the hob and hood manuals).', target: target(hood) });
      }
    }
  }
  for (const b of list) {
    const zone = frontSwingZone(b);
    if (!zone) continue;
    for (const ws of plan.walls.values()) {
      for (const o of ws.openings) {
        const z = doorZones(ws, o);
        if (z.swing && convexOverlap(zone, z.swing, 2)) {
          issues.push({ id: `bi-wswing-${b.id}-${o.id}`, severity: 'warning', title: `${label(b)} doors clash with a door swing`, detail: 'The wardrobe doors and the room door open into the same space. Consider sliding wardrobe doors or moving the wardrobe.', target: { type: 'builtin', id: b.id } });
        }
      }
    }
  }
  return issues;
}

/** Clear distance between the counter fronts of two facing runs (null when they do not face each other). */
export function galleyGap(a: BuiltIn, c: BuiltIn): number | null {
  const A = frameOf(a.rotation), C = frameOf(c.rotation);
  if (dot(A.f, C.f) > -0.95) return null;
  const ovA = a.kind === 'kitchen-base' ? param<number>(a, 'overhang') : 0;
  const ovC = c.kind === 'kitchen-base' ? param<number>(c, 'overhang') : 0;
  const frontA = localToPlan(a, 0, a.depth + ovA);
  const frontC = localToPlan(c, 0, c.depth + ovC);
  const gap = dot(sub(frontC, frontA), A.f);
  if (gap <= 0) return null;
  // Do the runs overlap along their length?
  const ua = [0, a.width];
  const pc = [dot(sub(localToPlan(c, 0, 0), a.position), A.u), dot(sub(localToPlan(c, c.width, 0), a.position), A.u)].sort((x, y) => x - y);
  if (pc[1] <= ua[0] || pc[0] >= ua[1]) return null;
  return gap;
}
