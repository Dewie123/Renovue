// Plan overlay for customisations, drawn the way an interior designer's plan shows them:
// false-ceiling outlines (dashed, with level), wall features as coloured strips on the face,
// curtains as wavy lines and blinds as straight lines on the room side of each window.
import type { Project, Vec2 } from '../model/types';
import type { PlanSolution, RoomOutline } from '../geometry/plan';
import { roomOnSide } from '../geometry/plan';
import { ceilingGeom } from '../geometry/custom3d';
import { add, mul, polygonCentroid } from '../geometry/vec';
import { useUI } from './uiStore';

export function PlanCustomLayer({ project, plan, roomOutlines, toScreen, scale }: {
  project: Project;
  plan: PlanSolution;
  roomOutlines: Map<string, RoomOutline>;
  toScreen: (p: Vec2) => Vec2;
  scale: number;
}) {
  const ui = useUI();
  const sel = ui.selection;
  const pick = (type: 'feature' | 'treatment' | 'room', id: string) => (e: React.PointerEvent) => {
    if (ui.tool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    ui.select({ type, id });
  };
  const path = (pts: Vec2[], close = true) =>
    pts.map((p, i) => `${i ? 'L' : 'M'} ${toScreen(p).x} ${toScreen(p).y}`).join(' ') + (close ? ' Z' : '');
  const polys = [...roomOutlines.entries()].map(([id, o]) => ({ id, poly: o.centre }));

  return (
    <g className="plan-custom">
      {/* False ceilings */}
      {Object.values(project.ceilings).map((c) => {
        const g = ceilingGeom(project, roomOutlines, c);
        if (!g) return null;
        const outline = c.kind === 'flat' ? g.inner : g.J;
        const lbl = polygonCentroid(c.kind === 'island' ? g.J : g.inner);
        const at = toScreen(c.kind === 'perimeter' || c.kind === 'lbox' ? add(g.J[0], { x: 120, y: 260 }) : lbl);
        const selected = sel?.type === 'room' && sel.id === c.roomId;
        return (
          <g key={c.id} className={`plan-ceiling ${selected ? 'selected' : ''}`} onPointerDown={pick('room', c.roomId)}>
            <path d={path(outline)} />
            {c.cove && c.kind !== 'flat' && <path d={path(outline)} className="cove" />}
            {scale > 0.04 && (
              <text x={at.x} y={at.y} className="plan-ceiling-label">
                FC {c.height}{c.cove && c.kind !== 'flat' ? ' · cove LED' : ''}
              </text>
            )}
          </g>
        );
      })}

      {/* Wall features */}
      {Object.values(project.features).map((f) => {
        const ws = plan.walls.get(f.wallId);
        if (!ws) return null;
        const s = f.side === 'L' ? 1 : -1;
        const off = ws.wall.thickness / 2 + Math.max(f.depth, 15) / 2;
        const a = toScreen(add(add(ws.wall.a, mul(ws.dir, f.start)), mul(ws.normal, s * off)));
        const b = toScreen(add(add(ws.wall.a, mul(ws.dir, f.end)), mul(ws.normal, s * off)));
        const color = project.materials[f.materialId]?.color ?? '#c9c9c9'; // grey = no finish (material deleted)
        const selected = sel?.type === 'feature' && sel.id === f.id;
        return (
          <line
            key={f.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            className={`plan-feature ${selected ? 'selected' : ''}`}
            style={{ stroke: color, strokeWidth: Math.max(3, Math.max(f.depth, 15) * scale) }}
            onPointerDown={pick('feature', f.id)}
          >
            <title>{f.label || f.kind}</title>
          </line>
        );
      })}

      {/* Curtains and blinds */}
      {Object.values(project.treatments).map((t) => {
        const o = project.openings[t.openingId];
        const ws = o ? plan.walls.get(o.wallId) : undefined;
        if (!o || !ws) return null;
        const side = t.side !== 'auto' ? t.side : roomOnSide(ws, 'L', polys) ? 'L' : roomOnSide(ws, 'R', polys) ? 'R' : 'L';
        const s = side === 'L' ? 1 : -1;
        const curtain = t.kind === 'curtain' || t.kind === 'sheer' || t.kind === 'day-night';
        const recess = t.mount === 'recess' && !curtain;
        const half = (recess ? o.width : o.width + 2 * t.overlap) / 2;
        const dist = recess ? ws.wall.thickness / 2 - 50 : ws.wall.thickness / 2 + (curtain ? 120 : 45);
        const pt = (u: number, n = 0) => toScreen(add(add(ws.wall.a, mul(ws.dir, o.offset + u)), mul(ws.normal, s * (dist + n))));
        const selected = sel?.type === 'treatment' && sel.id === t.id;
        let d: string;
        if (curtain) {
          // Two stacks drawn as waves, gathered towards the sides by the open amount.
          const w = half * (1 - 0.78 * t.open);
          const wave = (u0: number, u1: number) => {
            const n = Math.max(4, Math.round(Math.abs(u1 - u0) / 80));
            const pts: string[] = [];
            for (let i = 0; i <= n; i++) {
              const u = u0 + ((u1 - u0) * i) / n;
              const p = pt(u, (i % 2 ? 1 : -1) * 25);
              pts.push(`${i ? 'L' : 'M'} ${p.x} ${p.y}`);
            }
            return pts.join(' ');
          };
          d = `${wave(-half, -half + w)} ${wave(half - w, half)}`;
        } else {
          const a = pt(-half);
          const b = pt(half);
          d = `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
        }
        return (
          <path key={t.id} d={d} className={`plan-treatment ${curtain ? 'curtain' : 'blind'} ${selected ? 'selected' : ''}`} onPointerDown={pick('treatment', t.id)}>
            <title>{t.kind}</title>
          </path>
        );
      })}
    </g>
  );
}
