import { useEffect, useRef, useState } from 'react';
import { Viewport, type ViewportStats } from '../render/viewport';
import { meshChanged, usePreviewChanges } from './HistoryPanel';
import { useProject } from '../model/store';
import { useUI } from './uiStore';
import { PaneBar, Segmented, Sep, Toggle } from './PaneBar';
import { PresetSwitch } from './PresetSwitch';
import { draggedMaterial, MATERIAL_MIME } from './dropTarget';
import { assignMaterial } from '../model/commands';
import { CameraButton } from './CameraSettings';
import { CompareView, canCompare, startCompare, stopCompare, takeCompareCamera, MAX_COMPARE, compareOptions } from './CompareView';
import { Columns2 } from 'lucide-react';

/** Surface keys a material can be assigned to. */
const ASSIGNABLE = /^(wall|room|feature|treatment|builtin|ceiling):/;

let shared: Viewport | null = null;
export const getViewport = () => shared;

export function Viewport3D() {
  const host = useRef<HTMLDivElement>(null);
  const vp = useRef<Viewport | null>(null);
  const [stats, setStats] = useState<ViewportStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const project = useProject((s) => s.project);
  const { levelId, hideCeilings, navMode, accurate, accurateQuality, phase, select, set, compare } = useUI();

  // Coming back from the compare view: keep looking where the compare panes were.
  useEffect(() => {
    if (compare) return;
    const cam = takeCompareCamera();
    if (cam) vp.current?.setCameraState(cam, false);
  }, [compare]);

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
    shared = v;
    v.onStats = setStats;
    v.whenReady().catch((e) => setError(String(e)));
    return () => {
      v.dispose();
      vp.current = null;
      shared = null;
    };
  }, []);

  useEffect(() => {
    vp.current?.update(project, { levelId, hideCeilings, phase });
  }, [project, levelId, hideCeilings, phase]);

  // Version history preview: outline what the previewed version changed.
  const changes = usePreviewChanges();
  useEffect(() => {
    vp.current?.setChangeMarks(changes ? (info) => meshChanged(changes, info) : null);
  }, [changes]);

  useEffect(() => {
    if (vp.current && vp.current.getNavMode() !== navMode) vp.current.setNavMode(navMode);
  }, [navMode]);


  useEffect(() => {
    vp.current?.setAccurate(accurate);
  }, [accurate]);

  useEffect(() => {
    vp.current?.setAccurateQuality(accurateQuality);
  }, [accurateQuality]);

  // Click-to-select (ignore drags).
  const down = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    down.current = { x: e.clientX, y: e.clientY };
  };
  // Drag a material from the panel onto any surface in 3D.
  const [drop, setDrop] = useState<{ x: number; y: number; label: string; ok: boolean } | null>(null);
  const dropHit = (e: React.DragEvent) => {
    const hit = vp.current?.pick(e.clientX, e.clientY);
    return hit && ASSIGNABLE.test(hit.info.key) ? hit : null;
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(MATERIAL_MIME)) return;
    e.preventDefault();
    const hit = dropHit(e);
    e.dataTransfer.dropEffect = hit ? 'copy' : 'none';
    vp.current?.highlight(hit?.object ?? null);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const m = useProject.getState().project.materials[draggedMaterial.id ?? ''];
    setDrop({ x: e.clientX - r.left, y: e.clientY - r.top, ok: !!hit, label: hit ? `${m?.name ?? 'Material'} → ${hit.info.label}` : 'Drop on a wall, floor, ceiling, feature, curtain or built-in' });
  };
  const onDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(MATERIAL_MIME)) return;
    e.preventDefault();
    const id = e.dataTransfer.getData(MATERIAL_MIME);
    const hit = dropHit(e);
    setDrop(null);
    vp.current?.highlight(null);
    if (id && hit) assignMaterial(hit.info.key, id);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current;
    down.current = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || e.button !== 0) return;
    const hit = vp.current?.pick(e.clientX, e.clientY);
    if (!hit) {
      select(null);
      vp.current?.highlight(null);
      return;
    }
    const { info, object } = hit;
    vp.current?.highlight(object);
    if (info.key.startsWith('light:')) select({ type: 'light', id: info.id });
    else if (info.kind === 'opening') select({ type: 'opening', id: info.id });
    else if (info.kind === 'electrical') select({ type: 'electrical', id: info.id });
    else if (info.kind === 'feature') select({ type: 'feature', id: info.id });
    else if (info.kind === 'treatment') select({ type: 'treatment', id: info.id });
    else if (info.kind === 'skirting') select({ type: 'room', id: info.id });
    else if (info.key.startsWith('ceiling:')) {
      const c = useProject.getState().project.ceilings[info.id];
      if (c) select({ type: 'room', id: c.roomId });
    }
    else if (info.kind === 'builtin') select({ type: 'builtin', id: info.id, key: info.key });
    else select({ type: 'surface', id: info.id, key: info.key });
  };

  const options = compareOptions(project);
  const bar = compare ? (
    <PaneBar
      title="Compare options" pane="3d"
      left={<>
        <Segmented
          value={compare.mode} onChange={(v) => set({ compare: { ...compare, mode: v } })} title="How to show the options"
          options={[
            { v: 'side', label: 'Side by side', title: 'Up to four options next to each other' },
            { v: 'slider', label: 'Slider', title: 'Two options in one picture: drag the divider across' },
          ]}
        />
        {compare.mode === 'side' && compare.ids.length < Math.min(MAX_COMPARE, options.length) && (
          <button
            className="pb-btn" title="Add another option to the comparison"
            onClick={() => { const next = options.find((o) => !compare.ids.includes(o.id)); if (next) set({ compare: { ...compare, ids: [...compare.ids, next.id] } }); }}
          >+ Add option</button>
        )}
        <Sep />
        <Toggle on={!hideCeilings} onClick={() => set({ hideCeilings: !hideCeilings })} title="Show ceilings (false ceilings, coves)">Ceilings</Toggle>
      </>}
      right={<>
        <span className="pb-readout" title="Every option is shown at the same exposure, so differences in brightness are real">Same exposure</span>
        <button className="pb-btn on" onClick={stopCompare} title="Close the comparison (Esc)">Done</button>
      </>}
    />
  ) : (
    <PaneBar
      title="3D view" pane="3d"
      left={<>
        <button className="pb-btn" onClick={() => vp.current?.standardView('top')} title="Top view: look straight down">Top</button>
        <Toggle on={navMode === 'walk'} onClick={() => set({ navMode: navMode === 'walk' ? 'orbit' : 'walk' })} title="Walk through at eye height: W A S D to move, drag to look">Walk</Toggle>
        <Toggle on={!hideCeilings} onClick={() => set({ hideCeilings: !hideCeilings })} title="Show ceilings (false ceilings, coves)">Ceilings</Toggle>
        <PresetSwitch />
        <button
          className="pb-btn" disabled={!canCompare(project)} onClick={() => startCompare()}
          title={canCompare(project) ? 'Compare design options side by side from the same camera' : 'Save at least two presets to compare options side by side'}
        ><Columns2 size={13} /><span className="pb-label"> Compare</span></button>
      </>}
      right={<>
        <Segmented
          value={phase} onChange={(v) => set({ phase: v })} title="Which version of the home to show"
          options={[
            { v: 'existing', label: 'Before', title: 'The home as it is today' },
            { v: 'proposed', label: 'After', title: 'The home after renovation' },
            { v: 'changes', label: 'Changes', title: 'Red: hacked / removed · Green: new' },
          ]}
        />
        <Sep />
        <CameraButton />
        <Toggle on={accurate} accent onClick={() => set({ accurate: !accurate })} title="Path-traced render: real bounce light, soft shadows, reflections. Refines while the camera is still.">Accurate</Toggle>
        {accurate && (
          <select className="pb-select" value={accurateQuality} onChange={(e) => set({ accurateQuality: e.target.value as 'draft' | 'good' | 'best' })} title="Samples per pixel before denoising">
            <option value="draft">Draft</option>
            <option value="good">Good</option>
            <option value="best">Best</option>
          </select>
        )}
      </>}
    />
  );

  return (
    <div className="pane">
    {bar}
    <div className="pane-body">
    <div
      className="viewport3d" onDragOver={onDragOver} onDrop={onDrop}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setDrop(null); vp.current?.highlight(null); } }}
    >
      {drop && <div className={`drop-tip${drop.ok ? '' : ' bad'}`} style={{ left: drop.x + 16, top: drop.y + 18 }}>{drop.label}</div>}
      <div ref={host} className="viewport3d-canvas" onPointerDown={onPointerDown} onPointerUp={onPointerUp} />
      {error && <div className="viewport-error">3D view failed to start: {error}</div>}
      {stats && (
        <div className="viewport-hud">
          {stats.backend} · {stats.fps.toFixed(0)} fps · EV {stats.ev100.toFixed(1)} · ~{stats.indoorLux.toFixed(0)} lx avg
        </div>
      )}
      {accurate && stats?.accurate && (
        <div className="viewport-accurate">
          {stats.accurate.stage === 'unsupported' || stats.accurate.stage === 'error'
            ? stats.accurate.message
            : stats.accurate.stage === 'building' || stats.accurate.stage === 'compiling'
              ? 'Accurate: preparing scene…'
              : stats.accurate.stage === 'denoising'
                ? `Accurate: denoising (${Math.floor(stats.accurate.samples)} samples)…`
                : stats.accurate.stage === 'complete'
                  ? `Accurate: done · ${Math.floor(stats.accurate.samples)} samples, denoised`
                  : `Accurate: ${Math.floor(stats.accurate.samples)} samples${stats.accurate.samples < 2 ? ' — hold still to refine' : ''}`}
        </div>
      )}
      {compare && <CompareView />}
      {navMode === 'walk' && !compare && <div className="viewport-hint">Walk: W A S D / arrows to move, drag to look, Shift to go faster</div>}
    </div>
    </div>
    </div>
  );
}
