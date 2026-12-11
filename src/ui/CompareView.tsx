// Compare view: two to four design options in the 3D pane at once, from the same camera, either
// side by side or as one picture split by a slider. Each option gets its own live 3D view; moving
// the camera in any of them moves them all. Exposure is fixed to one value for every option (the
// main view's at the moment compare started, unless the user fixed it already), so a brighter
// finish looks brighter instead of being evened out by auto exposure.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Viewport } from '../render/viewport';
import { useProject } from '../model/store';
import type { Project } from '../model/types';
import { designUnstored, matchingPreset, presetProject } from '../model/designPresets';
import { useUI } from './uiStore';
import { getViewport } from './Viewport3D';
import { switchToPreset } from './PresetsTab';
import { toast } from './Toast';

/** Option id for the design as it is now (saved as a preset or not). */
export const CURRENT = 'current';
export const MAX_COMPARE = 4;

/** Options that can be compared: the current design (when it isn't already a preset) and every preset. */
export function compareOptions(p: Project): { id: string; name: string }[] {
  const out = designUnstored(p) ? [{ id: CURRENT, name: 'Current design (unsaved)' }] : [];
  return [...out, ...p.presets.map((x) => ({ id: x.id, name: x.name }))];
}

export function canCompare(p: Project) {
  return compareOptions(p).length >= 2;
}

/** Open the compare view (3D maximised) with the given options, or the first few available. */
export function startCompare(ids?: string[], mode: 'side' | 'slider' = 'side') {
  const p = useProject.getState().project;
  const ui = useUI.getState();
  const list = (ids ?? compareOptions(p).map((o) => o.id)).slice(0, MAX_COMPARE);
  if (list.length < 2) {
    toast('Save at least two presets (or one preset plus a change) to compare options.');
    return;
  }
  ui.set({
    compare: { ids: list, mode, layoutBefore: ui.compare?.layoutBefore ?? ui.layout },
    layout: '3d', accurate: false, navMode: 'orbit',
  });
}

/** Leave the compare view, back to the layout from before. */
export function stopCompare() {
  const ui = useUI.getState();
  if (!ui.compare) return;
  ui.set({ compare: null, layout: ui.compare.layoutBefore });
}

/** Camera to hand back to the main 3D view when compare closes. */
let lastCompareCamera: ReturnType<Viewport['getCameraState']> | null = null;
export const takeCompareCamera = () => { const c = lastCompareCamera; lastCompareCamera = null; return c; };

export function CompareView() {
  const project = useProject((s) => s.project);
  const compare = useUI((s) => s.compare)!;
  const { levelId, hideCeilings, phase } = useUI();
  const set = useUI((s) => s.set);

  // One exposure for every option, chosen once when compare opens.
  const [ev] = useState(() => (project.environment.exposureMode === 'manual' ? project.environment.ev100 : getViewport()?.stats.ev100 ?? 6));
  const env = useMemo(() => ({ ...project.environment, exposureMode: 'manual' as const, ev100: project.environment.exposureMode === 'manual' ? project.environment.ev100 : ev }), [project.environment, ev]);

  const options = compareOptions(project);
  const valid = compare.ids.filter((id) => id === CURRENT || project.presets.some((p) => p.id === id));
  const shown = compare.mode === 'slider' ? valid.slice(0, 2) : valid;

  // The project to draw for each option shown.
  const built = useMemo(() => shown.map((id) => {
    if (id === CURRENT) return { id, project: { ...project, environment: env }, error: null as string | null };
    const pr = project.presets.find((x) => x.id === id)!;
    try {
      return { id, project: { ...presetProject(project, pr), environment: env }, error: null };
    } catch (e) {
      return { id, project: null, error: `Could not load “${pr.name}”: ${e instanceof Error ? e.message : String(e)}` };
    }
  }), [shown.join('|'), project, env]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fewer than two options left (presets deleted meanwhile): leave compare.
  useEffect(() => { if (valid.length < 2) stopCompare(); }, [valid.length]);

  // ---- Camera sync: the pane under the pointer drives, the others follow. ----
  const vps = useRef<(Viewport | null)[]>([]);
  const driver = useRef(0);
  const setDriver = (i: number) => {
    driver.current = i;
    vps.current.forEach((v, k) => v && (v.acceptKeys = k === i));
  };
  const register = (i: number, v: Viewport | null) => {
    vps.current[i] = v;
    if (!v) return;
    // Start where the other panes (or the main 3D view) are looking.
    const from = vps.current.find((x, k) => x && k !== i) ?? getViewport();
    if (from) v.setCameraState(from.getCameraState(), false);
    v.acceptKeys = i === driver.current;
    v.controls.addEventListener('update', () => {
      if (driver.current !== i) return;
      const cam = v.getCameraState();
      lastCompareCamera = cam;
      vps.current.forEach((o, k) => { if (o && k !== i) o.setCameraState(cam, false); });
    });
  };

  // Side-by-side grid shape follows the pane's proportions.
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWide(el.clientWidth >= el.clientHeight * 0.75));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = shown.length;
  const grid: CSSProperties = compare.mode === 'slider' ? {} : n === 2
    ? (wide ? { gridTemplateColumns: '1fr 1fr' } : { gridTemplateRows: '1fr 1fr' })
    : n === 3 && wide ? { gridTemplateColumns: '1fr 1fr 1fr' } : { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' };

  const [split, setSplit] = useState(50);
  const dragSplit = (e: React.PointerEvent) => {
    e.stopPropagation();
    const el = box.current!;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      setSplit(Math.min(98, Math.max(2, ((ev.clientX - r.left) / r.width) * 100)));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const choose = (slot: number, id: string) => {
    const ids = [...valid];
    const other = ids.indexOf(id);
    if (other >= 0) ids[other] = ids[slot]; // swap when the option is already shown
    ids[slot] = id;
    set({ compare: { ...compare, ids } });
  };
  const remove = (slot: number) => set({ compare: { ...compare, ids: valid.filter((_, k) => k !== slot) } });
  const use = (id: string) => {
    stopCompare();
    if (id !== CURRENT) void switchToPreset(id);
  };

  const label = (slot: number, id: string, side?: 'left' | 'right') => (
    <div className={`cmp-label${side ? ` ${side}` : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <select value={id} onChange={(e) => choose(slot, e.target.value)} aria-label={`Option ${slot + 1}`}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      {id !== CURRENT && matchingPreset(project)?.id !== id && (
        <button className="pb-btn" onClick={() => use(id)} title="Close compare and switch the design to this option">Use this</button>
      )}
      {compare.mode === 'side' && n > 2 && <button className="pb-btn icon" onClick={() => remove(slot)} title="Remove from the comparison">✕</button>}
    </div>
  );

  return (
    <div className={`compare-view mode-${compare.mode}`} ref={box} style={grid}>
      {built.map((b, i) => {
        const clip: CSSProperties | undefined = compare.mode === 'slider' && i === 1 ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined;
        return (
          <div key={i} className="cmp-cell" style={clip} onPointerDown={() => setDriver(i)} onPointerEnter={() => setDriver(i)} onWheel={() => setDriver(i)}>
            {b.project
              ? <CompareCell index={i} project={b.project} opts={{ levelId, hideCeilings, phase }} register={register} />
              : <div className="viewport-error">{b.error}</div>}
            {compare.mode === 'side' && label(i, b.id)}
          </div>
        );
      })}
      {compare.mode === 'slider' && n === 2 && (
        <>
          {label(0, shown[0], 'left')}
          {label(1, shown[1], 'right')}
          <div className="cmp-divider" style={{ left: `${split}%` }} onPointerDown={dragSplit} role="separator" aria-valuenow={Math.round(split)} title="Drag to compare">
            <span className="cmp-handle">⇆</span>
          </div>
        </>
      )}
    </div>
  );
}

function CompareCell({ index, project, opts, register }: {
  index: number; project: Project; opts: { levelId: string; hideCeilings: boolean; phase: 'proposed' | 'existing' | 'changes' };
  register: (i: number, v: Viewport | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const vp = useRef<Viewport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!host.current) return;
    let v: Viewport;
    try {
      v = new Viewport(host.current);
    } catch (e) {
      setError(String(e));
      return;
    }
    vp.current = v;
    v.whenReady().catch((e) => setError(String(e)));
    register(index, v);
    return () => { register(index, null); v.dispose(); vp.current = null; };
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { vp.current?.update(project, opts); }, [project, opts.levelId, opts.hideCeilings, opts.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div ref={host} className="viewport3d-canvas" />
      {error && <div className="viewport-error">3D view failed to start: {error}</div>}
    </>
  );
}
