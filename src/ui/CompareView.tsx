// Compare view (opened from the Presets panel): two to four design options at once, over the plan
// and 3D panes. Each option shows its 2D plan, its 3D view, or both; the options sit side by side
// or are split by a slider (drag across to wipe from one to the other).
//
// - Plans are drawn with the same bounds, so they line up exactly (also under the slider).
// - Each 3D view is a live Viewport; moving the camera in any of them moves them all.
// - Exposure is fixed to one value for every option (the main view's when compare opened, unless
//   the user fixed it already), so a brighter finish looks brighter instead of being evened out.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Viewport } from '../render/viewport';
import { useProject } from '../model/store';
import type { Project } from '../model/types';
import { designUnstored, matchingPreset, presetProject } from '../model/designPresets';
import { planBounds, planSvg, type PlanBounds } from '../export/planSvg';
import { useUI } from './uiStore';
import { getViewport } from './Viewport3D';
import { switchToPreset } from './PresetsTab';
import { toast } from './Toast';
import { PaneBar, Segmented, Sep, Toggle } from './PaneBar';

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

/** Open the compare view with the given options, or the first few available. */
export function startCompare(ids?: string[]) {
  const p = useProject.getState().project;
  const list = (ids ?? compareOptions(p).map((o) => o.id)).slice(0, MAX_COMPARE);
  if (list.length < 2) {
    toast('Save at least two presets (or one preset plus a change) to compare options.');
    return;
  }
  const prev = useUI.getState().compare;
  // Accurate (path tracing) is paused: the main 3D view is hidden while comparing.
  useUI.getState().set({ compare: { ids: list, mode: prev?.mode ?? 'side', show: prev?.show ?? 'both' }, accurate: false, navMode: 'orbit' });
}

export function stopCompare() {
  if (useUI.getState().compare) useUI.getState().set({ compare: null });
}

/** Camera to hand back to the main 3D view when compare closes. */
let lastCompareCamera: ReturnType<Viewport['getCameraState']> | null = null;
export const takeCompareCamera = () => { const c = lastCompareCamera; lastCompareCamera = null; return c; };

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export function CompareView() {
  const project = useProject((s) => s.project);
  const compare = useUI((s) => s.compare)!;
  const { levelId, hideCeilings, phase } = useUI();
  const set = useUI((s) => s.set);
  const show3d = compare.show !== 'plan';
  const showPlan = compare.show !== '3d';

  // One exposure for every option, chosen once when compare opens.
  const [ev] = useState(() => (project.environment.exposureMode === 'manual' ? project.environment.ev100 : getViewport()?.stats.ev100 ?? 6));
  const env = useMemo(() => ({ ...project.environment, exposureMode: 'manual' as const, ev100: project.environment.exposureMode === 'manual' ? project.environment.ev100 : ev }), [project.environment, ev]);

  const options = compareOptions(project);
  const valid = compare.ids.filter((id) => id === CURRENT || project.presets.some((p) => p.id === id));
  const shown = compare.mode === 'slider' ? valid.slice(0, 2) : valid;
  const key = shown.join('|');

  // The project to draw for each option shown.
  const built = useMemo(() => shown.map((id) => {
    if (id === CURRENT) return { id, project: { ...project, environment: env } as Project, error: null as string | null };
    const pr = project.presets.find((x) => x.id === id)!;
    try {
      return { id, project: { ...presetProject(project, pr), environment: env }, error: null };
    } catch (e) {
      return { id, project: null, error: `Could not load “${pr.name}”: ${e instanceof Error ? e.message : String(e)}` };
    }
  }), [key, project, env]); // eslint-disable-line react-hooks/exhaustive-deps

  // Plans: one shared extent so every plan is drawn at the same place and scale.
  const plans = useMemo(() => {
    if (!showPlan) return [];
    const bs = built.map((b) => { try { return b.project ? planBounds(b.project, levelId) : null; } catch { return null; } }).filter(Boolean) as PlanBounds[];
    if (!bs.length) return built.map(() => null);
    const bounds = {
      minX: Math.min(...bs.map((b) => b.minX)), minY: Math.min(...bs.map((b) => b.minY)),
      maxX: Math.max(...bs.map((b) => b.maxX)), maxY: Math.max(...bs.map((b) => b.maxY)),
    };
    return built.map((b) => { try { return b.project ? svgUrl(planSvg(b.project, levelId, { bounds, noScaleBar: true, margin: 400 })) : null; } catch { return null; } });
  }, [built, levelId, showPlan]);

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

  // Grid shape follows the area's proportions.
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1200, h: 800 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = shown.length;
  // Columns: as many as fit with each option at least ~1/1.6 as wide as it is tall (a plan over a
  // 3D view is tall, so 'both' prefers one row of columns).
  const cellAspect = compare.show === 'both' ? 0.55 : 1.1;
  let cols = n;
  while (cols > 1 && size.w / cols < (size.h / Math.ceil(n / cols)) * cellAspect) cols--;
  const grid: CSSProperties = compare.mode === 'slider' ? {} : { gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${Math.ceil(n / cols)}, 1fr)` };

  const [split, setSplit] = useState(50);
  const dragSplit = (e: React.PointerEvent) => {
    e.stopPropagation();
    const el = box.current!;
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
  const add = () => { const next = options.find((o) => !valid.includes(o.id)); if (next) set({ compare: { ...compare, ids: [...valid, next.id] } }); };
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

  const body = (i: number) => {
    const b = built[i];
    if (!b.project) return <div className="viewport-error">{b.error}</div>;
    return (
      <div className={`cmp-body show-${compare.show}`}>
        {showPlan && (
          <div className="cmp-plan">{plans[i] ? <img src={plans[i]!} alt="" draggable={false} /> : <div className="hint">No plan on this level.</div>}</div>
        )}
        {show3d && (
          <div className="cmp-3d">
            <CompareCell index={i} project={b.project} opts={{ levelId, hideCeilings, phase }} register={register} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="compare-overlay">
      <PaneBar
        title="Compare options"
        left={<>
          <Segmented
            value={compare.mode} onChange={(v) => set({ compare: { ...compare, mode: v } })} title="How to lay the options out"
            options={[
              { v: 'side', label: 'Side by side', title: 'Up to four options next to each other' },
              { v: 'slider', label: 'Slider', title: 'Two options split by a divider: drag it across to wipe from one to the other' },
            ]}
          />
          <Segmented
            value={compare.show} onChange={(v) => set({ compare: { ...compare, show: v } })} title="What to show for each option"
            options={[
              { v: 'both', label: 'Plan + 3D', title: 'The 2D plan above the 3D view' },
              { v: '3d', label: '3D', title: 'The 3D view only' },
              { v: 'plan', label: 'Plan', title: 'The 2D plan only' },
            ]}
          />
          {compare.mode === 'side' && valid.length < Math.min(MAX_COMPARE, options.length) && (
            <button className="pb-btn" onClick={add} title="Add another option to the comparison">+ Add option</button>
          )}
          {show3d && <><Sep /><Toggle on={!hideCeilings} onClick={() => set({ hideCeilings: !hideCeilings })} title="Show ceilings (false ceilings, coves)">Ceilings</Toggle></>}
        </>}
        right={<>
          {show3d && <span className="pb-readout" title="Every option is seen from the same camera at the same exposure, so differences in brightness are real">Same camera and exposure</span>}
          <button className="pb-btn on" onClick={stopCompare} title="Close the comparison (Esc)">Done</button>
        </>}
      />
      <div className={`compare-view mode-${compare.mode}`} ref={box} style={grid}>
        {built.map((b, i) => (
          <div
            key={i} className="cmp-cell" style={compare.mode === 'slider' && i === 1 ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined}
            onPointerDown={() => setDriver(i)} onPointerEnter={() => setDriver(i)} onWheel={() => setDriver(i)}
          >
            {body(i)}
            {compare.mode === 'side' && label(i, b.id)}
          </div>
        ))}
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
    v.update(project, opts);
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
