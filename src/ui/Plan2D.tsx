// 2D plan editor: to-scale drawing with rulers, live dimensions, snapping and typed lengths.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePreviewChanges } from './HistoryPanel';
import { isChanged } from '../model/history';
import { useProject } from '../model/store';
import type { Vec2 } from '../model/types';
import { DOOR_PRESETS, WINDOW_PRESETS, ELECTRICAL_PRESETS } from '../model/presets';
import { findFaces, roomOutline, solvePlan, nearestWall } from '../geometry/plan';
import { PlanCustomLayer } from './PlanCustom';
import { add, angleOf, closestOnSegment, dist, mul, norm, perp, pointInPolygon, polygonCentroid, sub } from '../geometry/vec';
import {
  addElectrical, addLight, addOpening, addRectRoom, addRoomLabel, addWall, deleteSelection, moveNode, moveWall, settleWalls, wallRails,
  type WallRails,
} from '../model/commands';
import { useUI } from './uiStore';
import { newProject } from './fileio';
import { PaneBar, Sep, Toggle } from './PaneBar';
import { dropTargetAt, draggedMaterial, MATERIAL_MIME, type DropTarget } from './dropTarget';
import { assignMaterial } from '../model/commands';
import { BuiltinsLayer, dragBuiltin, hitBuiltin, placeBuiltinAt } from './PlanBuiltins';
import { ToolOptionsBar } from './ToolOptionsBar';
import { PlanCompass } from './PlanCompass';
import type { ElectricalKind } from '../model/types';

interface View { ox: number; oy: number; s: number } // screen = (world - o) * s; s = px per mm

const RULER = 22;
const fmt = (mm: number) => Math.round(mm).toLocaleString('en-SG');
const fmtArea = (m2: number) => `${m2.toFixed(2)} m²`;

/** Pick a "nice" step (mm) so that ticks are at least minPx apart. */
function niceStep(s: number, minPx: number) {
  const steps = [1, 5, 10, 50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  return steps.find((st) => st * s >= minPx) ?? 100000;
}

interface Snap { p: Vec2; kind: 'node' | 'wall' | 'grid' | 'free'; guides: { from: Vec2; to: Vec2 }[]; angleSnapped?: boolean }

export function Plan2D() {
  const svgRef = useRef<SVGSVGElement>(null);
  // Version history preview: what the previewed version changed gets an amber outline.
  const changes = usePreviewChanges();
  const chg = (id: string, kind: string) => (changes && isChanged(changes, kind, id) ? 'changed' : '');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ ox: -1500, oy: -1500, s: 0.06 });
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [chain, setChain] = useState<Vec2[]>([]); // wall tool: points placed so far
  const [rectStart, setRectStart] = useState<Vec2 | null>(null);
  const [measure, setMeasure] = useState<Vec2[]>([]);
  const [typed, setTyped] = useState('');
  const [showDims, setShowDims] = useState(true);
  // Name tool: the box being typed into. `roomId` is the room already named in the space that was
  // clicked (it is renamed); without one a new name is placed at `at`.
  const [naming, setNaming] = useState<{ at: Vec2; roomId: string | null; value: string } | null>(null);
  // Enter commits and removes the box, and a box that is removed loses focus, which commits too:
  // the name is taken once, from here, whichever comes first.
  const namingOpen = useRef(false);
  namingOpen.current = !!naming;
  const commitName = (n: { at: Vec2; roomId: string | null; value: string } | null) => {
    if (!namingOpen.current) return;
    namingOpen.current = false;
    setNaming(null);
    const name = n?.value.trim();
    if (!n || !name) return;
    if (!n.roomId) { addRoomLabel(n.at, levelId, name); return; }
    const id = n.roomId;
    const room = useProject.getState().project.rooms[id];
    if (room && room.name !== name) useProject.getState().update('Rename room', (d) => void (d.rooms[id].name = name));
    ui.select({ type: 'room', id });
  };
  const drag = useRef<null | { kind: 'pan' | 'node' | 'wall' | 'opening' | 'light' | 'room' | 'builtin'; id?: string; start: Vec2; last: Vec2; screen: Vec2; view: View; node?: Vec2; rails?: WallRails | null; moved?: boolean }>(null);
  const fitted = useRef(false);

  const project = useProject((s) => s.project);
  const ui = useUI();
  const levelId = ui.levelId;
  const planEmpty = !Object.values(project.walls).some((w) => w.levelId === levelId) && !Object.values(project.rooms).some((r) => r.levelId === levelId);

  const plan = useMemo(() => solvePlan(project, levelId), [project, levelId]);
  const faces = useMemo(() => findFaces(project, levelId), [project, levelId]);
  const rooms = useMemo(() => {
    return Object.values(project.rooms)
      .filter((r) => r.levelId === levelId)
      .map((r) => ({ room: r, outline: roomOutline(faces, r.seed) }));
  }, [project, faces, levelId]);
  const nodes = plan.nodes;

  // Resize observer.
  useEffect(() => {
    const el = svgRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const pts = Object.values(project.walls).filter((w) => w.levelId === levelId).flatMap((w) => [w.a, w.b]);
    if (!pts.length) {
      setView({ ox: -1000, oy: -1000, s: Math.min(size.w, size.h) / 12000 });
      return;
    }
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const pad = 1500;
    const s = Math.min((size.w - RULER - 40) / (maxX - minX + 2 * pad), (size.h - RULER - 40) / (maxY - minY + 2 * pad));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setView({ s, ox: cx - (size.w + RULER) / 2 / s, oy: cy - (size.h + RULER) / 2 / s });
  }, [project.walls, levelId, size]);

  useEffect(() => {
    if (!fitted.current && size.w > 100) {
      fitted.current = true;
      fit();
    }
  }, [size, fit]);

  // ---- Material drag and drop (from the Materials panel) ------------------------------------
  const [drop, setDrop] = useState<{ at: Vec2; target: DropTarget | null } | null>(null);
  const isMaterialDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(MATERIAL_MIME);
  const resolveDrop = (e: React.DragEvent) => {
    const w = toWorld(e.clientX, e.clientY);
    const m = project.materials[draggedMaterial.id ?? ''];
    return dropTargetAt(project, levelId, plan.walls, rooms, w, view.s, m, e.altKey);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!isMaterialDrag(e)) return;
    e.preventDefault();
    const target = resolveDrop(e);
    e.dataTransfer.dropEffect = target?.key ? 'copy' : 'none';
    const r = svgRef.current!.getBoundingClientRect();
    setDrop({ at: { x: e.clientX - r.left, y: e.clientY - r.top }, target });
  };
  const onDrop = (e: React.DragEvent) => {
    if (!isMaterialDrag(e)) return;
    e.preventDefault();
    const id = e.dataTransfer.getData(MATERIAL_MIME);
    const target = resolveDrop(e);
    setDrop(null);
    if (id && target?.key) assignMaterial(target.key, id);
  };

  const toScreen = (p: Vec2): Vec2 => ({ x: (p.x - view.ox) * view.s, y: (p.y - view.oy) * view.s });
  const toWorld = (cx: number, cy: number): Vec2 => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (cx - r.left) / view.s + view.ox, y: (cy - r.top) / view.s + view.oy };
  };

  // ---- Snapping ---------------------------------------------------------------------------------
  /**
   * Snapping for drawing and dragging. By default points snap to existing corners, walls,
   * alignment guides, 15° angles and the visible minor grid (100 mm at normal zoom, finer when
   * zoomed in). Holding Alt (`free`) turns all of it off for free placement (1 mm).
   */
  const computeSnap = (raw: Vec2, from: Vec2 | null, free: boolean): Snap => {
    if (free) return { p: { x: Math.round(raw.x), y: Math.round(raw.y) }, kind: 'free', guides: [] };
    const tolMm = 12 / view.s;
    const gridStep = niceStep(view.s, 12); // the minor grid lines drawn on screen
    const guides: Snap['guides'] = [];
    // 1. Existing corners.
    let best: Vec2 | null = null;
    let bestD = tolMm;
    for (const n of nodes) {
      const d = dist(n.point, raw);
      if (d < bestD) {
        bestD = d;
        best = n.point;
      }
    }
    if (from && dist(chain[0] ?? from, raw) < tolMm && chain.length > 2) return { p: chain[0], kind: 'node', guides };
    if (best) return { p: { ...best }, kind: 'node', guides };
    let p = { ...raw };
    let angleSnapped = false;
    // 2. Angle snap (15° steps) relative to the previous point.
    if (from && !free) {
      const d = sub(raw, from);
      const L = Math.hypot(d.x, d.y);
      const a = angleOf(d);
      const step = Math.PI / 12;
      const snapped = Math.round(a / step) * step;
      if (Math.abs(snapped - a) < (4 * Math.PI) / 180 && L > 0) {
        p = add(from, { x: Math.cos(snapped) * L, y: Math.sin(snapped) * L });
        angleSnapped = true;
      }
    }
    // 3. Alignment with existing corners (horizontal / vertical guides).
    if (!free) {
      for (const n of nodes) {
        if (Math.abs(n.point.x - p.x) < tolMm * 0.6 && (!from || Math.abs(from.x - p.x) > tolMm || angleSnapped === false)) {
          if (!angleSnapped || (from && Math.abs(from.y - p.y) < 1)) {
            p.x = n.point.x;
            guides.push({ from: n.point, to: { ...p } });
          }
        }
        if (Math.abs(n.point.y - p.y) < tolMm * 0.6) {
          if (!angleSnapped || (from && Math.abs(from.x - p.x) < 1)) {
            p.y = n.point.y;
            guides.push({ from: n.point, to: { ...p } });
          }
        }
      }
    }
    // 4. On an existing wall centreline.
    if (!guides.length) {
      for (const w of Object.values(project.walls)) {
        if (w.levelId !== levelId) continue;
        const c = closestOnSegment(p, w.a, w.b);
        if (c.distance < tolMm * 0.7) {
          return { p: { x: Math.round(c.point.x), y: Math.round(c.point.y) }, kind: 'wall', guides, angleSnapped };
        }
      }
    }
    // 5. The visible grid.
    if (!angleSnapped) {
      if (!guides.some((g) => g.from.x === p.x)) p.x = Math.round(p.x / gridStep) * gridStep;
      if (!guides.some((g) => g.from.y === p.y)) p.y = Math.round(p.y / gridStep) * gridStep;
    } else if (from) {
      // Keep the angle; round the length to the grid step.
      const d = sub(p, from);
      const L = Math.round(Math.hypot(d.x, d.y) / gridStep) * gridStep;
      p = add(from, mul(norm(d), L));
    }
    return { p, kind: guides.length ? 'node' : 'grid', guides, angleSnapped };
  };

  // ---- Hit testing (select tool) -----------------------------------------------------------------
  const hitTest = (p: Vec2) => {
    const tol = 8 / view.s;
    for (const l of Object.values(project.lights)) {
      if (l.levelId === levelId && dist(l.position, p) < Math.max(tol, l.size / 2 + 40)) return { type: 'light' as const, id: l.id };
    }
    for (const e of Object.values(project.electrical)) {
      const pos = electricalPos(e.id);
      if (pos && dist(pos, p) < Math.max(tol, 120)) return { type: 'electrical' as const, id: e.id };
    }
    for (const ws of plan.walls.values()) {
      for (const o of ws.openings) {
        const c = add(ws.wall.a, mul(ws.dir, o.offset));
        const local = sub(p, c);
        const along = Math.abs(local.x * ws.dir.x + local.y * ws.dir.y);
        const across = Math.abs(local.x * ws.normal.x + local.y * ws.normal.y);
        if (along < o.width / 2 && across < ws.wall.thickness / 2 + tol) return { type: 'opening' as const, id: o.id };
      }
    }
    const bi = hitBuiltin(project, levelId, p);
    if (bi) return { type: 'builtin' as const, id: bi };
    for (const ws of plan.walls.values()) {
      const c = closestOnSegment(p, ws.wall.a, ws.wall.b);
      if (c.distance < ws.wall.thickness / 2 + tol) return { type: 'wall' as const, id: ws.wall.id };
    }
    for (const { room, outline } of rooms) {
      if (dist(room.seed, p) < 25 / view.s) return { type: 'room' as const, id: room.id };
      if (outline && pointInPolygon(p, outline.inner)) return { type: 'room' as const, id: room.id };
    }
    return null;
  };

  const electricalPos = (id: string): Vec2 | null => {
    const e = project.electrical[id];
    if (!e) return null;
    if (e.wallId && project.walls[e.wallId]) {
      const w = project.walls[e.wallId];
      const dir = norm(sub(w.b, w.a));
      const n = perp(dir);
      const s = e.side === 'L' ? 1 : -1;
      return add(add(w.a, mul(dir, e.offset)), mul(n, s * (w.thickness / 2 + 60)));
    }
    return e.position ?? null;
  };

  // ---- Pointer handlers -------------------------------------------------------------------------
  const wallSpec = { type: ui.wallType, thickness: ui.wallThickness };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const w = toWorld(e.clientX, e.clientY);
    const screen = { x: e.clientX, y: e.clientY };
    // Pan: middle or right button (Alt is reserved for free, unsnapped drawing).
    if (e.button === 1 || e.button === 2) {
      drag.current = { kind: 'pan', start: w, last: w, screen, view };
      return;
    }
    if (e.button !== 0) return;
    const tool = ui.tool;
    if (tool === 'select') {
      // Corner handles of the selected wall first.
      const tol = 10 / view.s;
      if (ui.selection?.type === 'wall') {
        const sw = project.walls[ui.selection.id];
        for (const end of sw ? [sw.a, sw.b] : []) {
          if (dist(end, w) < tol) {
            drag.current = { kind: 'node', start: w, last: w, screen, view, node: { ...end } };
            return;
          }
        }
      }
      const hit = hitTest(w);
      if (!hit) {
        ui.select(null);
        drag.current = { kind: 'pan', start: w, last: w, screen, view };
        return;
      }
      ui.select({ type: hit.type, id: hit.id });
      const kind = hit.type === 'electrical' ? null : hit.type;
      // Where a wall stands on another (the stem of a T) is settled now, for the whole drag.
      if (kind) drag.current = { kind, id: hit.id, start: w, last: w, screen, view, rails: kind === 'wall' ? wallRails(hit.id) : undefined };
      return;
    }
    if (tool === 'wall') {
      const sp = computeSnap(w, chain[chain.length - 1] ?? null, e.altKey);
      if (chain.length === 0) {
        setChain([sp.p]);
      } else {
        const last = chain[chain.length - 1];
        addWall(last, sp.p, wallSpec, levelId);
        if (chain.length > 1 && dist(sp.p, chain[0]) < 1) setChain([]);
        else setChain([...chain, sp.p]);
      }
      setTyped('');
      return;
    }
    if (tool === 'room') {
      setRectStart(computeSnap(w, null, e.altKey).p);
      return;
    }
    if (tool === 'door' || tool === 'window' || tool === 'opening') {
      const near = nearestWall(project, w, 20 / view.s, levelId);
      if (!near) return;
      const L = dist(near.wall.a, near.wall.b);
      const offset = Math.round(near.t * L / 10) * 10;
      if (tool === 'door') {
        const p = DOOR_PRESETS[ui.doorPreset] ?? DOOR_PRESETS[1];
        addOpening(near.wall.id, 'door', offset, p.width, p.height, 0, p.style);
      } else if (tool === 'window') {
        const p = WINDOW_PRESETS[ui.windowPreset] ?? WINDOW_PRESETS[0];
        addOpening(near.wall.id, 'window', offset, p.width, p.height, p.sill, p.style);
      } else {
        addOpening(near.wall.id, 'opening', offset, 1200, 2100, 0, 'opening');
      }
      return;
    }
    if (tool === 'light') {
      // Clicking an existing fitting selects it (and drags it) instead of stacking a new one on top.
      const hit = hitTest(w);
      if (hit?.type === 'light') {
        ui.select({ type: 'light', id: hit.id });
        drag.current = { kind: 'light', id: hit.id, start: w, last: w, screen, view };
        return;
      }
      const p ={ x: Math.round(w.x / 50) * 50, y: Math.round(w.y / 50) * 50 };
      const id = addLight(p, ui.lightKind, levelId);
      ui.select({ type: 'light', id });
      return;
    }
    if (tool === 'electrical') {
      const near = nearestWall(project, w, 30 / view.s, levelId);
      if (!near) return;
      const dir = norm(sub(near.wall.b, near.wall.a));
      const side = (w.x - near.point.x) * -dir.y + (w.y - near.point.y) * dir.x >= 0 ? 'L' : 'R';
      const offset = Math.round(near.t * dist(near.wall.a, near.wall.b) / 10) * 10;
      const id = addElectrical(ui.electricalKind as ElectricalKind, near.wall.id, offset, side, levelId);
      ui.select({ type: 'electrical', id });
      return;
    }
    if (tool === 'builtin') {
      ui.select({ type: 'builtin', id: placeBuiltinAt(project, levelId, w, ui.builtinKind, view.s, plan.walls) });
      return;
    }
    if (tool === 'roomLabel') {
      // The name is typed into a box in the plan. (It used to be asked for with window.prompt, which
      // the installed app does not have: there the click did nothing at all.)
      // A space that already has a name is renamed, not given a second name on top of the first.
      const here = rooms.find(({ room, outline }) => (outline ? pointInPolygon(w, outline.inner) : dist(room.seed, w) < 25 / view.s));
      const next = { at: here ? here.room.seed : w, roomId: here?.room.id ?? null, value: here?.room.name ?? '' };
      // Opened after this press has finished: the press itself moves the keyboard focus to the plan,
      // which would take it straight back out of a box opened now and close it.
      setTimeout(() => setNaming(next), 0);
      return;
    }
    if (tool === 'measure') {
      const sp = computeSnap(w, measure.length === 1 ? measure[0] : null, e.altKey);
      setMeasure(measure.length === 1 ? [measure[0], sp.p] : [sp.p]);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const w = toWorld(e.clientX, e.clientY);
    setCursor(w);
    const dg = drag.current;
    if (dg) {
      if (dg.kind === 'pan') {
        const dx = (e.clientX - dg.screen.x) / dg.view.s;
        const dy = (e.clientY - dg.screen.y) / dg.view.s;
        setView({ ...dg.view, ox: dg.view.ox - dx, oy: dg.view.oy - dy });
        return;
      }
      if (dg.kind === 'node' && dg.node) {
        const sp = computeSnap(w, null, e.altKey);
        if (dist(sp.p, dg.node) > 0.5) {
          moveNode(dg.node, sp.p, levelId);
          dg.node = sp.p;
          dg.moved = true;
        }
        setSnap(sp);
        return;
      }
      if (dg.kind === 'wall' && dg.id) {
        const wall = project.walls[dg.id];
        if (!wall) return;
        // Walls move perpendicular to themselves, in 10 mm steps.
        const n = perp(norm(sub(wall.b, wall.a)));
        const total = (w.x - dg.start.x) * n.x + (w.y - dg.start.y) * n.y;
        const moved = (dg.last.x - dg.start.x) * n.x + (dg.last.y - dg.start.y) * n.y;
        const stepTotal = Math.round(total / 10) * 10;
        const delta = stepTotal - Math.round(moved / 10) * 10;
        if (delta !== 0) {
          moveWall(dg.id, mul(n, delta), 'wall-drag', dg.rails);
          dg.moved = true;
          dg.last = add(dg.start, mul(n, stepTotal));
        }
        return;
      }
      if (dg.kind === 'opening' && dg.id) {
        const o = project.openings[dg.id];
        const wall = o && project.walls[o.wallId];
        if (!o || !wall) return;
        const c = closestOnSegment(w, wall.a, wall.b);
        const L = dist(wall.a, wall.b);
        const off = Math.max(o.width / 2 + 20, Math.min(L - o.width / 2 - 20, Math.round((c.t * L) / 10) * 10));
        if (off !== o.offset) useProject.getState().update('Move opening', (d) => void (d.openings[dg.id!].offset = off), `op-${dg.id}`);
        return;
      }
      if (dg.kind === 'light' && dg.id) {
        const p = { x: Math.round(w.x / 10) * 10, y: Math.round(w.y / 10) * 10 };
        useProject.getState().update('Move light', (d) => void (d.lights[dg.id!].position = p), `light-${dg.id}`);
        return;
      }
      if (dg.kind === 'builtin' && dg.id) {
        dragBuiltin(dg.id, dg.start, w, view.s, e.altKey, plan.walls);
        return;
      }
      if (dg.kind === 'room' && dg.id) {
        const p = { x: Math.round(w.x / 10) * 10, y: Math.round(w.y / 10) * 10 };
        useProject.getState().update('Move room label', (d) => void (d.rooms[dg.id!].seed = p), `room-${dg.id}`);
        return;
      }
    }
    if (ui.tool === 'wall' || ui.tool === 'room' || ui.tool === 'measure') {
      const from = ui.tool === 'wall' ? chain[chain.length - 1] ?? null : ui.tool === 'measure' && measure.length === 1 ? measure[0] : null;
      setSnap(computeSnap(w, from, e.altKey));
    } else setSnap(null);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const dg = drag.current;
    drag.current = null;
    if (dg?.kind === 'node') setSnap(null);
    // A wall or corner let go: join it into the plan where it now lies (wallGraph.ts).
    if (dg?.moved && dg.kind === 'wall' && dg.id) settleWalls(levelId, [dg.id], 'Move wall', 'wall-drag');
    if (dg?.moved && dg.kind === 'node' && dg.node) {
      const at = dg.node;
      const ids = Object.values(useProject.getState().project.walls)
        .filter((x) => x.levelId === levelId && (dist(x.a, at) <= 2 || dist(x.b, at) <= 2)).map((x) => x.id);
      settleWalls(levelId, ids, 'Move corner', 'node-drag');
    }
    if (ui.tool === 'room' && rectStart) {
      const p = computeSnap(toWorld(e.clientX, e.clientY), null, e.altKey).p;
      addRectRoom(rectStart, p, wallSpec, levelId);
      setRectStart(null);
    }
  };

  const onDoubleClick = () => {
    if (ui.tool === 'wall') setChain([]);
  };

  /** Zoom by a factor about the centre of the drawing area (toolbar buttons). */
  const zoomBy = (factor: number) => {
    const mx = (size.w + RULER) / 2;
    const my = (size.h + RULER) / 2;
    const s = Math.max(0.005, Math.min(3, view.s * factor));
    setView({ s, ox: view.ox + mx / view.s - mx / s, oy: view.oy + my / view.s - my / s });
  };
  // Drawing scale at 96 dpi: one screen px = 25.4/96 mm of paper.
  const scaleN = 1 / (view.s * (25.4 / 96));
  const niceScale = scaleN >= 10 ? Math.round(scaleN / 5) * 5 : Math.round(scaleN * 10) / 10;

  const onWheel = (e: React.WheelEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const factor = Math.exp(-e.deltaY * 0.0015);
    const s = Math.max(0.005, Math.min(3, view.s * factor));
    const wx = mx / view.s + view.ox;
    const wy = my / view.s + view.oy;
    setView({ s, ox: wx - mx / s, oy: wy - my / s });
  };

  // Keyboard: typed lengths, Enter, Escape, Delete.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const st = useUI.getState();
      if (st.tool === 'wall' && chain.length > 0) {
        if (/^[0-9.]$/.test(e.key)) {
          setTyped((s) => s + e.key);
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (e.key === 'Backspace') {
          setTyped((s) => s.slice(0, -1));
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter' && typed && cursor) {
          const L = parseFloat(typed);
          const last = chain[chain.length - 1];
          const target = snap?.p ?? cursor;
          const dir = norm(sub(target, last));
          if (L > 0 && (dir.x || dir.y)) {
            const p = add(last, mul(dir, L));
            const rp = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
            addWall(last, rp, wallSpec, levelId);
            setChain([...chain, rp]);
          }
          setTyped('');
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter' || e.key === 'Escape') {
          setChain([]);
          setTyped('');
          return;
        }
      }
      if (e.key === 'Escape') {
        setChain([]);
        setRectStart(null);
        setMeasure([]);
        setTyped('');
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.tool === 'select' && st.selection) {
        deleteSelection(st.selection);
        st.select(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  useEffect(() => {
    if (ui.tool !== 'wall') {
      setChain([]);
      setTyped('');
    }
    if (ui.tool !== 'room') setRectStart(null);
    if (ui.tool !== 'measure') setMeasure([]);
  }, [ui.tool]);

  // Something is half drawn: told to the rest of the UI (the reference board fades out from under the pointer).
  const drawing = chain.length > 0 || rectStart !== null || measure.length === 1;
  useEffect(() => {
    useUI.getState().set({ planBusy: drawing });
    return () => useUI.getState().set({ planBusy: false });
  }, [drawing]);

  // ---- Rendering --------------------------------------------------------------------------------
  const sel = ui.selection;
  const pts = (ps: Vec2[]) => ps.map((p) => { const q = toScreen(p); return `${q.x},${q.y}`; }).join(' ');

  const gridMinor = niceStep(view.s, 12);
  const gridMajor = gridMinor * (gridMinor >= 1000 ? 5 : 10);
  const x0 = view.ox;
  const x1 = view.ox + size.w / view.s;
  const y0 = view.oy;
  const y1 = view.oy + size.h / view.s;
  const gridLines: React.ReactNode[] = [];
  if (gridMinor <= 1000) {
    for (let x = Math.floor(x0 / gridMinor) * gridMinor; x <= x1; x += gridMinor) {
      const sx = (x - view.ox) * view.s;
      gridLines.push(<line key={`gx${x}`} x1={sx} y1={0} x2={sx} y2={size.h} className={x % gridMajor === 0 ? 'grid-major' : 'grid-minor'} />);
    }
    for (let y = Math.floor(y0 / gridMinor) * gridMinor; y <= y1; y += gridMinor) {
      const sy = (y - view.oy) * view.s;
      gridLines.push(<line key={`gy${y}`} x1={0} y1={sy} x2={size.w} y2={sy} className={y % gridMajor === 0 ? 'grid-major' : 'grid-minor'} />);
    }
  }

  const liveFrom = ui.tool === 'wall' ? chain[chain.length - 1] : ui.tool === 'measure' && measure.length === 1 ? measure[0] : null;
  let liveTo = snap?.p ?? cursor;
  if (liveFrom && liveTo && typed) {
    const L = parseFloat(typed);
    const dir = norm(sub(liveTo, liveFrom));
    if (L > 0 && (dir.x || dir.y)) liveTo = add(liveFrom, mul(dir, L));
  }

  return (
    <div className="pane">
    <PaneBar
      title="2D plan" pane="plan"
      left={<>
        <button className="pb-btn icon" onClick={() => zoomBy(1 / 1.25)} title="Zoom out (or scroll)">−</button>
        <span className="pb-readout" title="Screen drawing scale (at 96 dpi)">1:{niceScale.toLocaleString()}</span>
        <button className="pb-btn icon" onClick={() => zoomBy(1.25)} title="Zoom in (or scroll)">+</button>
        <button className="pb-btn" onClick={fit} title="Zoom to fit the whole plan">Fit</button>
        <Sep />
        <Toggle on={showDims} onClick={() => setShowDims(!showDims)} title="Show wall face dimensions">Dimensions</Toggle>
      </>}
      right={<span className="pb-readout coords">{cursor ? `x ${fmt(cursor.x)}  y ${fmt(cursor.y)} mm` : ''}</span>}
    />
    <div className="pane-body">
    <ToolOptionsBar />
    <div className="plan2d">
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={onDoubleClick}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        onDragOver={onDragOver}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDrop(null); }}
        onDrop={onDrop}
        className={`tool-${ui.tool}`}
      >
        <rect width={size.w} height={size.h} className="plan-bg" />
        {project.underlay && (
          <image
            href={project.underlay.src}
            x={(project.underlay.x - view.ox) * view.s}
            y={(project.underlay.y - view.oy) * view.s}
            width={undefined}
            opacity={project.underlay.opacity}
            transform={`scale(1)`}
          />
        )}
        <g>{gridLines}</g>

        {/* Rooms */}
        {rooms.map(({ room, outline }) =>
          outline ? (
            <polygon key={room.id} points={pts(outline.inner)} className={`room-fill ${sel?.type === 'room' && sel.id === room.id ? 'selected' : ''} ${chg(room.id, 'room')}`} />
          ) : null,
        )}

        {/* Walls */}
        {[...plan.walls.values()].map((ws) => (
          <polygon
            key={ws.wall.id}
            points={pts(ws.footprint)}
            className={`wall wall-${ws.wall.type} ${ws.wall.phase} ${sel?.type === 'wall' && sel.id === ws.wall.id ? 'selected' : ''} ${chg(ws.wall.id, 'wall')}`}
          />
        ))}
        {Object.values(project.walls)
          .filter((w) => w.levelId === levelId && w.phase === 'demolish')
          .map((w) => {
            const a = toScreen(w.a);
            const b = toScreen(w.b);
            return <line key={w.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="wall-demolish" strokeWidth={Math.max(2, w.thickness * view.s)} />;
          })}

        {/* Openings */}
        {[...plan.walls.values()].flatMap((ws) =>
          ws.openings.map((o) => {
            const c = add(ws.wall.a, mul(ws.dir, o.offset));
            const half = mul(ws.dir, o.width / 2);
            const t = mul(ws.normal, ws.wall.thickness / 2);
            const corners = [sub(sub(c, half), t), add(sub(c, t), half), add(add(c, half), t), add(sub(c, half), t)];
            const selected = sel?.type === 'opening' && sel.id === o.id;
            const hingeSide = o.flipX ? 1 : -1;
            const swing = o.flipY ? -1 : 1;
            const hinge = add(add(c, mul(ws.dir, (hingeSide * o.width) / 2)), mul(ws.normal, (swing * ws.wall.thickness) / 2));
            const leafEnd = add(hinge, mul(ws.normal, swing * (o.width - 80)));
            const closedEnd = add(hinge, mul(ws.dir, -hingeSide * (o.width - 80)));
            const hS = toScreen(hinge);
            const lS = toScreen(leafEnd);
            const cS = toScreen(closedEnd);
            const r = (o.width - 80) * view.s;
            const sweep = (hingeSide * swing > 0) !== (ws.dir.x * ws.normal.y - ws.dir.y * ws.normal.x > 0) ? 1 : 0;
            return (
              <g key={o.id} className={`opening opening-${o.kind} ${selected ? 'selected' : ''} ${chg(o.id, 'opening')}`}>
                <polygon points={pts(corners)} className="opening-gap" />
                {o.kind === 'window' && (
                  <>
                    <line {...lineProps(toScreen(sub(c, half)), toScreen(add(c, half)))} className="window-line" />
                    <line {...lineProps(toScreen(add(sub(c, half), mul(t, 0.5))), toScreen(add(add(c, half), mul(t, 0.5))))} className="window-line" />
                    <line {...lineProps(toScreen(sub(sub(c, half), mul(t, 0.5))), toScreen(sub(add(c, half), mul(t, 0.5))))} className="window-line" />
                  </>
                )}
                {o.kind === 'door' && o.style !== 'sliding' && o.style !== 'pocket' && (
                  <>
                    <line x1={hS.x} y1={hS.y} x2={lS.x} y2={lS.y} className="door-leaf" />
                    <path d={`M ${lS.x} ${lS.y} A ${r} ${r} 0 0 ${sweep} ${cS.x} ${cS.y}`} className="door-swing" />
                  </>
                )}
                {o.kind === 'door' && (o.style === 'sliding' || o.style === 'pocket') && (
                  <line {...lineProps(toScreen(add(sub(c, half), mul(t, 1.3))), toScreen(add(c, mul(t, 1.3))))} className="door-leaf" />
                )}
              </g>
            );
          }),
        )}

        <BuiltinsLayer project={project} levelId={levelId} toScreen={toScreen} scale={view.s} selectedId={sel?.type === 'builtin' ? sel.id : undefined} changes={changes} ghostAt={ui.tool === 'builtin' ? cursor : null} solved={plan.walls} />

        {/* Wall dimensions (internal face lengths) */}
        {showDims && view.s > 0.02 &&
          [...plan.walls.values()].flatMap((ws) =>
            (['L', 'R'] as const).map((side) => {
              const range = side === 'L' ? ws.leftRange : ws.rightRange;
              const len = Math.abs(range[1] - range[0]);
              if (len < 150) return null;
              const s = side === 'L' ? 1 : -1;
              const off = mul(ws.normal, s * (ws.wall.thickness / 2));
              const a = add(add(ws.wall.a, mul(ws.dir, range[0])), off);
              const b = add(add(ws.wall.a, mul(ws.dir, range[1])), off);
              return <Dim key={`${ws.wall.id}${side}`} a={toScreen(a)} b={toScreen(b)} offsetPx={16} normal={{ x: ws.normal.x * s, y: ws.normal.y * s }} label={sel?.type === 'wall' && sel.id === ws.wall.id ? `${side === 'L' ? 'A' : 'B'}  ${fmt(len)}` : fmt(len)} subtle />;
            }),
          )}

        {/* Ceilings, wall features, curtains & blinds */}
        <PlanCustomLayer
          project={project} plan={plan} scale={view.s} toScreen={toScreen}
          roomOutlines={new Map(rooms.filter((r) => r.outline).map((r) => [r.room.id, r.outline!]))}
        />

        {/* Room labels */}
        {rooms.map(({ room, outline }) => {
          const c = toScreen(room.seed);
          const centre = outline ? polygonCentroid(outline.inner) : room.seed;
          void centre;
          return (
            <g key={`lbl-${room.id}`} className={`room-label ${sel?.type === 'room' && sel.id === room.id ? 'selected' : ''}`}>
              <text x={c.x} y={c.y} textAnchor="middle">{room.name}</text>
              {outline && <text x={c.x} y={c.y + 15} textAnchor="middle" className="room-area">{fmtArea(outline.areaM2)}</text>}
              {!outline && <text x={c.x} y={c.y + 15} textAnchor="middle" className="room-warn">not enclosed</text>}
            </g>
          );
        })}

        {/* While a room is not enclosed: the wall ends that meet nothing, which is where the gap is. */}
        {rooms.some((r) => !r.outline) && nodes.filter((n) => n.degree === 1).map((n, i) => {
          const c = toScreen(n.point);
          return (
            <g key={`loose-${i}`} className="loose-end">
              <circle cx={c.x} cy={c.y} r={7} />
              <title>This wall end meets no other wall. A room is enclosed once its walls join up all the way round.</title>
            </g>
          );
        })}

        {/* Lights */}
        {Object.values(project.lights)
          .filter((l) => l.levelId === levelId)
          .map((l) => {
            const c = toScreen(l.position);
            const r = Math.max(5, (l.size / 2) * view.s);
            const selected = sel?.type === 'light' && sel.id === l.id;
            return (
              <g key={l.id} className={`light-symbol ${l.on ? '' : 'off'} ${selected ? 'selected' : ''} ${chg(l.id, 'light')}`}>
                <circle cx={c.x} cy={c.y} r={r} />
                <line x1={c.x - r * 0.7} y1={c.y - r * 0.7} x2={c.x + r * 0.7} y2={c.y + r * 0.7} />
                <line x1={c.x - r * 0.7} y1={c.y + r * 0.7} x2={c.x + r * 0.7} y2={c.y - r * 0.7} />
              </g>
            );
          })}

        {/* Electrical points */}
        {Object.values(project.electrical)
          .filter((e) => e.levelId === levelId)
          .map((e) => {
            const p = electricalPos(e.id);
            if (!p) return null;
            const c = toScreen(p);
            const selected = sel?.type === 'electrical' && sel.id === e.id;
            return (
              <g key={e.id} className={`elec-symbol ${selected ? 'selected' : ''} ${chg(e.id, 'electrical')}`}>
                <circle cx={c.x} cy={c.y} r={8} />
                <text x={c.x} y={c.y + 3.5} textAnchor="middle">{ELECTRICAL_PRESETS[e.kind].symbol}</text>
              </g>
            );
          })}

        {/* Selected wall: handles and both face lengths */}
        {sel?.type === 'wall' && project.walls[sel.id] && (() => {
          const w = project.walls[sel.id];
          const a = toScreen(w.a);
          const b = toScreen(w.b);
          return (
            <g className="handles">
              <circle cx={a.x} cy={a.y} r={6} />
              <circle cx={b.x} cy={b.y} r={6} />
            </g>
          );
        })()}

        {/* Snap guides */}
        {snap?.guides.map((g, i) => {
          const a = toScreen(g.from);
          const b = toScreen(g.to);
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="guide" />;
        })}

        {/* Live wall preview with dimension */}
        {liveFrom && liveTo && (() => {
          const a = toScreen(liveFrom);
          const b = toScreen(liveTo);
          const L = dist(liveFrom, liveTo);
          const ang = ((angleOf(sub(liveTo, liveFrom)) * 180) / Math.PI + 360) % 360;
          const n = perp(norm(sub(liveTo, liveFrom)));
          return (
            <g>
              {ui.tool === 'wall' && (
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="live-wall" strokeWidth={Math.max(2, ui.wallThickness * view.s)} />
              )}
              <Dim a={a} b={b} offsetPx={-28} normal={n} label={`${typed ? typed + ' ↵' : fmt(L)} mm`} sub={`${ang.toFixed(1)}°`} live />
            </g>
          );
        })()}

        {/* Wall chain points */}
        {chain.map((p, i) => {
          const q = toScreen(p);
          return <circle key={i} cx={q.x} cy={q.y} r={4} className="chain-point" />;
        })}

        {/* Rectangle room preview */}
        {rectStart && snap && (() => {
          const a = toScreen(rectStart);
          const b = toScreen(snap.p);
          const wmm = Math.abs(snap.p.x - rectStart.x);
          const hmm = Math.abs(snap.p.y - rectStart.y);
          const x = Math.min(a.x, b.x);
          const y = Math.min(a.y, b.y);
          return (
            <g>
              <rect x={x} y={y} width={Math.abs(b.x - a.x)} height={Math.abs(b.y - a.y)} className="live-rect" />
              <Dim a={{ x, y }} b={{ x: x + Math.abs(b.x - a.x), y }} offsetPx={-20} normal={{ x: 0, y: 1 }} label={`${fmt(wmm)} mm`} live />
              <Dim a={{ x, y }} b={{ x, y: y + Math.abs(b.y - a.y) }} offsetPx={-20} normal={{ x: -1, y: 0 }} label={`${fmt(hmm)} mm`} live />
              <text x={x + Math.abs(b.x - a.x) / 2} y={y + Math.abs(b.y - a.y) / 2} textAnchor="middle" className="live-area">
                {fmtArea((wmm * hmm) / 1e6)}
              </text>
            </g>
          );
        })()}

        {/* Measure tool */}
        {measure.length === 2 && (
          <Dim a={toScreen(measure[0])} b={toScreen(measure[1])} offsetPx={-16} normal={perp(norm(sub(measure[1], measure[0])))} label={`${fmt(dist(measure[0], measure[1]))} mm`} live />
        )}

        {/* Snap marker */}
        {snap && (ui.tool === 'wall' || ui.tool === 'room' || ui.tool === 'measure' || drag.current?.kind === 'node') && (() => {
          const q = toScreen(snap.p);
          return snap.kind === 'node' ? (
            <rect x={q.x - 5} y={q.y - 5} width={10} height={10} className="snap-node" />
          ) : snap.kind === 'wall' ? (
            <path d={`M ${q.x - 6} ${q.y + 6} L ${q.x + 6} ${q.y - 6} M ${q.x - 6} ${q.y - 6} L ${q.x + 6} ${q.y + 6}`} className="snap-wall" />
          ) : (
            <circle cx={q.x} cy={q.y} r={3} className="snap-grid" />
          );
        })()}

        {/* Rulers */}
        <Rulers view={view} size={size} cursor={snap?.p ?? cursor} />

        {/* Material drop target preview */}
        {drop?.target?.highlight && (() => {
          const h = drop.target.highlight;
          const cls = `drop-hl${drop.target.key ? '' : ' bad'}`;
          if (h.kind === 'segment') {
            const a = toScreen(h.a), b = toScreen(h.b);
            return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={cls + ' seg'} />;
          }
          const poly = h.kind === 'polygon' ? h.poly : builtinFootprint(project, h.id);
          return <polygon points={poly.map((q) => { const v = toScreen(q); return `${v.x},${v.y}`; }).join(' ')} className={cls + ' area'} />;
        })()}
      </svg>
      {planEmpty && ui.tool !== 'wall' && ui.tool !== 'room' && <EmptyPlanHint />}
      <PlanCompass />
      {drop && (
        <div className={`drop-tip${drop.target?.key ? '' : ' bad'}`} style={{ left: drop.at.x + 16, top: drop.at.y + 18 }}>
          {drop.target ? drop.target.label : 'Drop on a wall, floor, feature, curtain or built-in'}
        </div>
      )}
      {naming && (() => {
        const c = toScreen(naming.at);
        return (
          <form className="plan-name-edit" style={{ left: c.x, top: c.y }} onSubmit={(e) => { e.preventDefault(); commitName(naming); }}>
            <input
              autoFocus
              list="plan-room-names"
              value={naming.value}
              placeholder="Room name"
              aria-label="Room name"
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setNaming({ ...naming, value: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); namingOpen.current = false; setNaming(null); } }}
              onBlur={() => commitName(naming)}
              onPointerDown={(e) => e.stopPropagation()}
            />
            <datalist id="plan-room-names">
              {ROOM_NAMES.map((n) => <option key={n} value={n} />)}
            </datalist>
            <span className="plan-name-hint">Enter to {naming.roomId ? 'rename' : 'name'} · Esc to cancel</span>
          </form>
        );
      })()}
      {typed && <div className="typed-length">Length: {typed} mm (centre line) — Enter to apply. Adjust a face length exactly in the wall inspector.</div>}
    </div>
    </div>
    </div>
  );
}

/** Names offered while typing a room name (anything else can be typed). */
const ROOM_NAMES = ['Living room', 'Dining', 'Living / Dining', 'Kitchen', 'Master bedroom', 'Bedroom 2', 'Bedroom 3', 'Study', 'Common bathroom', 'Master bathroom', 'Service yard', 'Household shelter', 'Balcony', 'Store', 'Foyer', 'Walk-in wardrobe'];

function lineProps(a: Vec2, b: Vec2) {
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

/** Architectural dimension line with extension lines, 45° ticks and an upright label. */
function Dim({ a, b, offsetPx, normal, label, sub: subLabel, live, subtle }: {
  a: Vec2; b: Vec2; offsetPx: number; normal: Vec2; label: string; sub?: string; live?: boolean; subtle?: boolean;
}) {
  const n = norm(normal);
  const o = mul(n, offsetPx);
  const a2 = add(a, o);
  const b2 = add(b, o);
  const d = norm(sub(b2, a2));
  const tick = (p: Vec2) => {
    const t = mul(norm(add(d, n)), 5);
    return <line x1={p.x - t.x} y1={p.y - t.y} x2={p.x + t.x} y2={p.y + t.y} />;
  };
  let ang = (Math.atan2(d.y, d.x) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  const m = mul(add(a2, b2), 0.5);
  const lift = mul(n, offsetPx >= 0 ? 9 : -9);
  const tp = add(m, lift);
  if (Math.hypot(b.x - a.x, b.y - a.y) < (subtle ? 30 : 2)) return null;
  return (
    <g className={`dim ${live ? 'live' : ''} ${subtle ? 'subtle' : ''}`}>
      <line x1={a.x} y1={a.y} x2={a2.x + mul(n, offsetPx >= 0 ? 3 : -3).x} y2={a2.y + mul(n, offsetPx >= 0 ? 3 : -3).y} className="ext" />
      <line x1={b.x} y1={b.y} x2={b2.x + mul(n, offsetPx >= 0 ? 3 : -3).x} y2={b2.y + mul(n, offsetPx >= 0 ? 3 : -3).y} className="ext" />
      <line x1={a2.x} y1={a2.y} x2={b2.x} y2={b2.y} />
      {tick(a2)}
      {tick(b2)}
      <text x={tp.x} y={tp.y} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${ang} ${tp.x} ${tp.y})`} className="dim-label">
        {label}
        {subLabel ? <tspan className="dim-sub"> · {subLabel}</tspan> : null}
      </text>
    </g>
  );
}

/** Top and left rulers in millimetres / metres, following pan & zoom, with a cursor marker. */
function Rulers({ view, size, cursor }: { view: View; size: { w: number; h: number }; cursor: Vec2 | null }) {
  const major = niceStep(view.s, 70);
  const minor = major / (major >= 1000 ? 10 : 5);
  const ticks: React.ReactNode[] = [];
  const label = (mm: number) => (major >= 1000 ? `${mm / 1000} m` : `${mm}`);
  const x0 = view.ox;
  const x1 = view.ox + size.w / view.s;
  for (let x = Math.floor(x0 / minor) * minor; x <= x1; x += minor) {
    const sx = (x - view.ox) * view.s;
    if (sx < RULER) continue;
    const isMajor = Math.abs(x % major) < 1e-6;
    ticks.push(<line key={`rx${x}`} x1={sx} y1={RULER} x2={sx} y2={isMajor ? 4 : RULER - 6} />);
    if (isMajor) ticks.push(<text key={`tx${x}`} x={sx + 3} y={11}>{label(Math.round(x))}</text>);
  }
  const y0 = view.oy;
  const y1 = view.oy + size.h / view.s;
  for (let y = Math.floor(y0 / minor) * minor; y <= y1; y += minor) {
    const sy = (y - view.oy) * view.s;
    if (sy < RULER) continue;
    const isMajor = Math.abs(y % major) < 1e-6;
    ticks.push(<line key={`ry${y}`} x1={RULER} y1={sy} x2={isMajor ? 4 : RULER - 6} y2={sy} />);
    if (isMajor) ticks.push(<text key={`ty${y}`} x={11} y={sy + 3} transform={`rotate(-90 11 ${sy + 3})`} textAnchor="start">{label(Math.round(y))}</text>);
  }
  const cx = cursor ? (cursor.x - view.ox) * view.s : null;
  const cy = cursor ? (cursor.y - view.oy) * view.s : null;
  return (
    <g className="rulers">
      <rect x={0} y={0} width={size.w} height={RULER} className="ruler-bg" />
      <rect x={0} y={0} width={RULER} height={size.h} className="ruler-bg" />
      {ticks}
      {cx !== null && cx > RULER && <line x1={cx} y1={0} x2={cx} y2={RULER} className="ruler-cursor" />}
      {cy !== null && cy > RULER && <line x1={0} y1={cy} x2={RULER} y2={cy} className="ruler-cursor" />}
      <rect x={0} y={0} width={RULER} height={RULER} className="ruler-corner" />
      <text x={3} y={14} className="ruler-unit">mm</text>
    </g>
  );
}

/** Plan footprint of a built-in (back-left anchor, rotation in degrees; see builtinSchema). */
function builtinFootprint(project: { builtins: Record<string, { position: Vec2; rotation: number; width: number; depth: number }> }, id: string): Vec2[] {
  const b = project.builtins[id];
  if (!b) return [];
  const r = (b.rotation * Math.PI) / 180;
  const u = { x: Math.cos(r), y: Math.sin(r) };
  const f = { x: -Math.sin(r), y: Math.cos(r) };
  const p0 = b.position;
  const p1 = add(p0, mul(u, b.width));
  return [p0, p1, add(p1, mul(f, b.depth)), add(p0, mul(f, b.depth))];
}

/**
 * Shown over an empty plan, so a new project says where to start: draw walls or a room. It goes
 * away once a drawing tool is chosen (the status bar then explains the tool).
 */
function EmptyPlanHint() {
  return (
    <div className="plan-empty">
      <div className="plan-empty-title">Draw your walls or a room to start</div>
      <div>or <button className="link" onClick={() => void newProject(true)}>open the sample homes</button> to look around first</div>
    </div>
  );
}
