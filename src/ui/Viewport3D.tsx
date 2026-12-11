import { useEffect, useRef, useState } from 'react';
import { Viewport, type ViewportStats } from '../render/viewport';
import { useProject } from '../model/store';
import { useUI } from './uiStore';

let shared: Viewport | null = null;
export const getViewport = () => shared;

export function Viewport3D() {
  const host = useRef<HTMLDivElement>(null);
  const vp = useRef<Viewport | null>(null);
  const [stats, setStats] = useState<ViewportStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const project = useProject((s) => s.project);
  const { levelId, hideCeilings, cutaway, navMode, ortho, accurate, accurateQuality, phase, select } = useUI();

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

  return (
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
      {navMode === 'walk' && <div className="viewport-hint">Walk: W A S D / arrows to move, drag to look, Shift to go faster</div>}
    </div>
  );
}
