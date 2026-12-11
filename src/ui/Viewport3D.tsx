import { useEffect, useRef, useState } from 'react';
import { Viewport, type ViewportStats } from '../render/viewport';
import { useProject } from '../model/store';
import { useUI } from './uiStore';
import { PaneBar, Segmented, Sep, Toggle } from './PaneBar';

let shared: Viewport | null = null;
export const getViewport = () => shared;

export function Viewport3D() {
  const host = useRef<HTMLDivElement>(null);
  const vp = useRef<Viewport | null>(null);
  const [stats, setStats] = useState<ViewportStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const project = useProject((s) => s.project);
  const { levelId, hideCeilings, cutaway, navMode, ortho, accurate, accurateQuality, phase, select, set } = useUI();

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
    vp.current?.update(project, { levelId, hideCeilings, cutHeight: cutaway ? 1200 : undefined, phase });
  }, [project, levelId, hideCeilings, cutaway, phase]);

  useEffect(() => {
    if (vp.current && vp.current.getNavMode() !== navMode) vp.current.setNavMode(navMode);
  }, [navMode]);

  useEffect(() => {
    if (vp.current && vp.current.isOrtho() !== ortho) vp.current.setOrtho(ortho);
  }, [ortho]);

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
    else select({ type: 'surface', id: info.id, key: info.key });
  };

  const bar = (
    <PaneBar
      title="3D view" pane="3d"
      right={<>
        <Toggle on={!hideCeilings} onClick={() => set({ hideCeilings: !hideCeilings })} title="Show ceilings (false ceilings, coves)">Ceilings</Toggle>
        <Toggle on={cutaway} onClick={() => set({ cutaway: !cutaway })} title="Cut walls at 1.2 m to see into rooms">Cutaway</Toggle>
        <Sep />
        <Segmented
          value={phase} onChange={(v) => set({ phase: v })} title="Which version of the home to show"
          options={[
            { v: 'existing', label: 'Before', title: 'The home as it is today' },
            { v: 'proposed', label: 'After', title: 'The home after renovation' },
            { v: 'changes', label: 'Changes', title: 'Red: hacked / removed · Green: new' },
          ]}
        />
        <Sep />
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
    <div className="viewport3d">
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
          {vp.current?.isAccurateFromAbove() && <div className="sub">Viewed from above the ceiling: daylight may enter through the open top. Use Walk or an interior view for true results.</div>}
        </div>
      )}
      {/* Camera controls float inside the view so the header stays one line in split layout. */}
      <div className="cam-strip" role="toolbar" aria-label="3D camera">
        <button onClick={() => vp.current?.standardView('top')} title="Top view: look straight down">Top</button>
        <button onClick={() => vp.current?.standardView('iso')} title="Isometric dollhouse view from a corner">Iso</button>
        <button onClick={() => vp.current?.fitAll()} title="Frame the whole home">Fit</button>
        <span className="cam-sep" />
        <button className={ortho ? 'on' : ''} aria-pressed={ortho} onClick={() => set({ ortho: !ortho })} title={ortho ? 'Orthographic (no perspective). Click for perspective.' : 'Perspective. Click for orthographic (true proportions).'}>{ortho ? 'Ortho' : 'Persp'}</button>
        <button className={navMode === 'walk' ? 'on' : ''} aria-pressed={navMode === 'walk'} onClick={() => set({ navMode: navMode === 'walk' ? 'orbit' : 'walk' })} title="Walk through at eye height: W A S D, drag to look">Walk</button>
      </div>
      {navMode === 'walk' && <div className="viewport-hint">Walk: W A S D / arrows to move, drag to look, Shift to go faster</div>}
    </div>
    </div>
    </div>
  );
}
