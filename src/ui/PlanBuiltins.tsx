// Built-ins in the 2D plan: footprints with architectural symbols (door swings, sinks, hobs, WC,
// shower screens; dashed for items hung above head height), plus the placement, hit-test, drag
// (snapping back-against walls) and rotate interactions used by Plan2D.
import { useEffect } from 'react';
import type { BuiltIn, Project, Vec2 } from '../model/types';
import { newId, useProject } from '../model/store';
import {
  centreOf, createBuiltin, footprint, frameOf, isOverhead, movedTo, param, planLabel, pointInBuiltin, rotated90, splitLeaves,
} from '../model/builtins';
import type { WallSolved } from '../geometry/plan';
import { addBuiltin, updateBuiltin } from '../model/commands';
import { add, sub } from '../geometry/vec';
import { useUI } from './uiStore';
import { isLoose, variantById } from '../model/furniture';
import { isChanged, type ChangeSet } from '../model/history';
import { furnitureSymbol } from './planFurniture';

type ToScreen = (p: Vec2) => Vec2;

/** Snap tolerance in mm for a given zoom (px per mm). */
const snapTol = (scale: number) => Math.max(250, 30 / scale);

// ---- Interaction helpers ------------------------------------------------------------------------

/** The built-in under a plan point (the smallest footprint wins, so wall cabinets over a run can be picked). */
export function hitBuiltin(project: Project, levelId: string, p: Vec2, margin = 0): string | null {
  let best: { id: string; area: number } | null = null;
  for (const b of Object.values(project.builtins ?? {})) {
    if (b.levelId !== levelId || !pointInBuiltin(b, p, margin)) continue;
    const area = b.width * b.depth;
    if (!best || area < best.area) best = { id: b.id, area };
  }
  return best?.id ?? null;
}

/** The item the Built-in tool places: a My carpentry template when one is armed, else a catalogue kind. */
function armedTemplate(project: Project) {
  const id = useUI.getState().builtinTemplate;
  return id ? project.builtinTemplates?.[id] ?? variantById(id) : undefined;
}

/** Place the tool's item (catalogue kind or My carpentry template) at a plan point, snapped to a nearby wall face. */
export function placeBuiltinAt(project: Project, levelId: string, p: Vec2, kind: string, scale: number, solved?: Map<string, WallSolved>): string {
  const b = createBuiltin(kind as BuiltIn['kind'], levelId, p, project, newId('bi'), snapTol(scale), solved, armedTemplate(project));
  return addBuiltin(b);
}

let dragOrigin: { id: string; key: string; centre: Vec2 } | null = null;

/** Drag a built-in by the pointer delta from `start`; snaps back-against walls (hold Alt for free). */
export function dragBuiltin(id: string, start: Vec2, now: Vec2, scale: number, free: boolean, solved?: Map<string, WallSolved>) {
  const st = useProject.getState();
  const b = st.project.builtins?.[id];
  if (!b) return;
  const key = `${id}:${start.x},${start.y}`;
  if (!dragOrigin || dragOrigin.key !== key) dragOrigin = { id, key, centre: centreOf(b) };
  const c = add(dragOrigin.centre, sub(now, start));
  const next = free ? movedTo(st.project, b, c, -1e9, solved) : movedTo(st.project, b, c, snapTol(scale), solved);
  if (free) {
    const g = { x: Math.round(next.position.x / 10) * 10, y: Math.round(next.position.y / 10) * 10 };
    next.position = g;
  }
  if (Math.abs(next.position.x - b.position.x) < 0.5 && Math.abs(next.position.y - b.position.y) < 0.5 && next.rotation === b.rotation) return;
  updateBuiltin(id, next, 'Move built-in', `bi-move-${id}`);
}

export function rotateBuiltin(id: string) {
  const b = useProject.getState().project.builtins?.[id];
  if (!b) return;
  updateBuiltin(id, { ...rotated90(b), wallId: undefined, side: undefined }, 'Rotate built-in', `bi-rot-${id}-${Date.now()}`);
}

/** Keyboard: R rotates the selected built-in by 90° (takes precedence over the Room tool shortcut). */
export function useBuiltinKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'r') return;
      const ui = useUI.getState();
      if (ui.selection?.type !== 'builtin' || (ui.tool !== 'select' && ui.tool !== 'builtin')) return;
      rotateBuiltin(ui.selection.id);
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

// ---- Drawing --------------------------------------------------------------------------------------

export function BuiltinsLayer({ project, levelId, toScreen, scale, selectedId, ghostAt, solved, changes }: {
  project: Project; levelId: string; toScreen: ToScreen; scale: number; selectedId?: string; ghostAt?: Vec2 | null; solved?: Map<string, WallSolved>;
  /** Version history preview: outline built-ins the previewed version changed. */
  changes?: ChangeSet | null;
}) {
  useBuiltinKeys();
  const ui = useUI();
  const list = Object.values(project.builtins ?? {}).filter((b) => b.levelId === levelId);
  // Floor items first, overhead (dashed) items on top.
  // Rugs lie under everything; things standing on tables and shelves are drawn over them.
  const layer = (b: BuiltIn) => (b.kind === 'rug' ? -1 : isOverhead(b) ? 3 : isLoose(b.kind) && b.elevation > 0 ? 2 : isLoose(b.kind) ? 1 : 0);
  list.sort((a, b) => layer(a) - layer(b));
  let ghost: BuiltIn | null = null;
  if (ghostAt && ui.tool === 'builtin') {
    try {
      ghost = createBuiltin(ui.builtinKind as BuiltIn['kind'], levelId, ghostAt, project, 'ghost', snapTol(scale), solved, armedTemplate(project));
    } catch {
      ghost = null;
    }
  }
  return (
    <g className="builtins">
      {list.map((b) => <BuiltinSymbol key={b.id} b={b} toScreen={toScreen} scale={scale} selected={b.id === selectedId} changed={!!changes && isChanged(changes, 'builtin', b.id)} />)}
      {ghost && <BuiltinSymbol b={ghost} toScreen={toScreen} scale={scale} ghost />}
    </g>
  );
}

const ARC = (x0: number, z0: number, r: number, a0: number, a1: number) => {
  const p0 = { x: x0 + r * Math.cos(a0), z: z0 + r * Math.sin(a0) };
  const p1 = { x: x0 + r * Math.cos(a1), z: z0 + r * Math.sin(a1) };
  const sweep = a1 > a0 ? 1 : 0;
  return `M ${p0.x} ${p0.z} A ${r} ${r} 0 0 ${sweep} ${p1.x} ${p1.z}`;
};

function BuiltinSymbol({ b, toScreen, scale, selected, ghost, changed }: { b: BuiltIn; toScreen: ToScreen; scale: number; selected?: boolean; ghost?: boolean; changed?: boolean }) {
  const { u, f } = frameOf(b.rotation);
  const o = toScreen(b.position);
  const m = `matrix(${scale * u.x} ${scale * u.y} ${scale * f.x} ${scale * f.y} ${o.x} ${o.y})`;
  const W = b.width, D = b.depth;
  const over = isOverhead(b);
  const cls = `builtin builtin-${b.kind} ${isLoose(b.kind) ? 'loose' : ''} ${over ? 'overhead' : ''} ${selected ? 'selected' : ''} ${ghost ? 'ghost' : ''} ${changed ? 'changed' : ''}`;
  const ns = { vectorEffect: 'non-scaling-stroke' as const };
  const parts: React.ReactNode[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number, c = 'sym') => parts.push(<line key={parts.length} x1={x0} y1={z0} x2={x1} y2={z1} className={c} {...ns} />);
  const rect = (x: number, z: number, w: number, d: number, c = 'sym', r = 0) => parts.push(<rect key={parts.length} x={x} y={z} width={w} height={d} rx={r} className={c} {...ns} />);
  const circle = (x: number, z: number, r: number, c = 'sym') => parts.push(<circle key={parts.length} cx={x} cy={z} r={r} className={c} {...ns} />);
  const ellipse = (x: number, z: number, rx: number, rz: number, c = 'sym') => parts.push(<ellipse key={parts.length} cx={x} cy={z} rx={rx} ry={rz} className={c} {...ns} />);
  const path = (d: string, c = 'sym') => parts.push(<path key={parts.length} d={d} className={c} {...ns} />);
  const cross = () => { line(0, 0, W, D, 'sym thin'); line(W, 0, 0, D, 'sym thin'); };

  switch (b.kind) {
    case 'kitchen-base': {
      const ov = param<number>(b, 'overhang');
      rect(0, 0, W, D + ov, 'sym thin');
      const sink = param<string>(b, 'sink');
      const sx = param<number>(b, 'sinkAt');
      const zc = (D + ov + 40) / 2;
      if (sink === 'single') { rect(sx - 340, zc - 200, 680, 400, 'sym', 40); circle(sx, zc, 30); }
      if (sink === 'double') for (const s of [-1, 1]) { rect(sx + s * 215 - 195, zc - 200, 390, 400, 'sym', 40); circle(sx + s * 215, zc, 28); }
      const hob = param<string>(b, 'hob');
      if (hob !== 'none') {
        const hx = param<number>(b, 'hobAt');
        const gas = hob.startsWith('gas');
        const n = Number(hob.split('-')[1]) || 3;
        const hw = gas ? (n === 2 ? 760 : 860) : n === 3 ? 590 : 770;
        rect(hx - hw / 2, zc - 250, hw, 500, 'sym', 10);
        const zones = splitLeaves(hx - hw / 2, hx + hw / 2, 9999, n === 4 ? 2 : n);
        zones.forEach(([a, c2], i) => {
          const cx = (a + c2) / 2;
          if (n === 4) { circle(cx, zc - 110, 90); circle(cx, zc + 110, 90); }
          else circle(cx, zc + (n === 3 && i === 1 ? -20 : 30), gas ? 75 : 110);
        });
      }
      break;
    }
    case 'kitchen-wall':
    case 'cooker-hood':
    case 'aircon':
    case 'water-heater':
    case 'mirror-cabinet':
    case 'shelving':
      cross();
      break;
    case 'kitchen-tall':
    case 'fridge':
      line(0, 0, W, D, 'sym thin');
      break;
    case 'wardrobe': {
      if (param<string>(b, 'doors') === 'sliding') {
        line(0, D - 15, W * 0.55, D - 15);
        line(W * 0.45, D - 40, W, D - 40);
      } else {
        const leaves = splitLeaves(0, W, 600, Math.round(param<number>(b, 'leaves')));
        leaves.forEach(([a, c2], i) => {
          const leftHinge = (leaves.length === 1 || (i % 2 === 0 && !(i === leaves.length - 1 && leaves.length % 2 === 1)));
          const hx = leftHinge ? a : c2;
          const w = c2 - a;
          line(hx, D, hx, D + w, 'sym thin');
          path(leftHinge ? ARC(hx, D, w, Math.PI / 2, 0) : ARC(hx, D, w, Math.PI / 2, Math.PI), 'sym swing');
        });
      }
      line(30, D / 2, W - 30, D / 2, 'sym rod');
      break;
    }
    case 'walk-in':
      line(30, D / 2, W - 30, D / 2, 'sym rod');
      break;
    case 'platform-bed':
      rect(60, 60, W / 2 - 90, 380, 'sym thin', 60);
      rect(W / 2 + 30, 60, W / 2 - 90, 380, 'sym thin', 60);
      line(0, D * 0.45, W, D * 0.45, 'sym thin');
      break;
    case 'vanity': {
      const bx = param<number>(b, 'basinAt') || W / 2;
      if (param<string>(b, 'basin') !== 'none') { ellipse(bx, D / 2 + 20, Math.min(260, W / 2 - 60), Math.min(190, D / 2 - 40)); circle(bx, D / 2 + 20, 18); }
      break;
    }
    case 'basin':
      ellipse(W / 2, D / 2 + 30, W / 2 - 20, D / 2 - 40);
      circle(W / 2, D / 2 + 30, 18);
      break;
    case 'wc': {
      const back = param<string>(b, 'type') === 'floor' ? 190 : 120;
      rect(W * 0.08, 0, W * 0.84, back, 'sym thin', 20);
      const L = D - back + 70;
      ellipse(W / 2, D - L / 2, W / 2, L / 2);
      ellipse(W / 2, D - L / 2 + 10, W / 2 - 50, L / 2 - 70, 'sym thin');
      break;
    }
    case 'shower': {
      const layout = param<string>(b, 'layout');
      line(0, 0, W, D, 'sym thin');
      line(W, 0, 0, D, 'sym thin');
      if (layout !== 'none') {
        line(0, D, W, D, 'sym glass');
        if (layout === 'corner') line(W, 0, W, D, 'sym glass');
        if (param<string>(b, 'door') === 'swing') {
          const dw = Math.min(750, W * 0.55);
          path(ARC(W - dw, D, dw, 0, Math.PI / 2), 'sym swing');
        }
      }
      if (param<string>(b, 'drain') === 'trap') rect(W / 2 - 75, D / 2 - 75, 150, 150, 'sym thin');
      if (param<string>(b, 'drain') === 'linear') rect(120, 70, W - 240, 70, 'sym thin');
      break;
    }
    case 'bathtub':
      rect(70, 80, W - 140, D - 150, 'sym', 150);
      circle(W - 200, D / 2 + 5, 25);
      break;
    case 'floor-trap':
      line(0, 0, W, D, 'sym thin');
      line(W, 0, 0, D, 'sym thin');
      break;
    case 'washer':
      circle(W / 2, D / 2, Math.min(W, D) * 0.32);
      break;
    case 'refuse-chute': {
      // As on an HDB floor plan: the shaft crossed corner to corner, and the hopper as a small box
      // on the face it opens from.
      line(0, 0, W, D, 'sym thin');
      line(W, 0, 0, D, 'sym thin');
      const side = param<string>(b, 'hopper');
      const hw = Math.min(param<number>(b, 'hopperWidth'), (side === 'front' ? W : D) - 60);
      if (side === 'front') rect((W - hw) / 2, D, hw, 90, 'sym');
      else if (side === 'left') rect(-90, (D - hw) / 2, 90, hw, 'sym');
      else if (side === 'right') rect(W, (D - hw) / 2, 90, hw, 'sym');
      break;
    }
    case 'custom':
      if (b.elevation >= 1200 || param<string>(b, 'fronts') === 'panel') cross();
      else line(0, D - 20, W, D - 20, 'sym thin');
      break;
    default:
      if (!furnitureSymbol(b, { line, rect, circle, ellipse, path })) line(0, D - 20, W, D - 20, 'sym thin');
  }

  const c = toScreen(centreOf(b));
  const label = planLabel(b);
  const showLabel = !ghost && scale * Math.min(W, Math.max(D, 300)) > 26 && scale > 0.04;
  let ang = b.rotation;
  while (ang > 90) ang -= 180;
  while (ang < -90) ang += 180;
  return (
    <g className={cls} data-id={b.id}>
      <polygon points={footprint(b).map((p) => { const q = toScreen(p); return `${q.x},${q.y}`; }).join(' ')} className="outline" />
      <g transform={m}>{parts}</g>
      {showLabel && (
        b.kind === 'refuse-chute' ? (
          // Two lines over the cross, on a patch of the plan colour so the words stay readable.
          <text x={c.x} y={c.y} textAnchor="middle" dominantBaseline="middle" className="builtin-label on-cross" transform={`rotate(${ang} ${c.x} ${c.y})`}>
            {label.split(' ').map((word, i, all) => <tspan key={i} x={c.x} dy={i === 0 ? `${-(all.length - 1) * 0.55}em` : '1.1em'}>{word}</tspan>)}
          </text>
        ) : (
          <text x={c.x} y={c.y} textAnchor="middle" dominantBaseline="middle" className="builtin-label" transform={`rotate(${ang} ${c.x} ${c.y})`}>{label}</text>
        )
      )}
    </g>
  );
}
