// Camera settings for the 3D view: how the picture is exposed, not what is in the home. They sit
// on the 3D view's own bar (a "Camera" button with a small popover), next to the picture they
// change. Light fittings are a design decision and live in the Lighting panel.
//
// They are saved with the project but are not part of a design preset: switching presets keeps
// them, so options are compared under the same exposure.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Aperture } from 'lucide-react';
import { useProject } from '../model/store';
import { getViewport } from './Viewport3D';

export function CameraButton() {
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const env = useProject((s) => s.project.environment);

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { const t = e.target as Node; if (!wrap.current?.contains(t) && !pop.current?.contains(t)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key); };
  }, [open]);

  return (
    <div className="pb-pop-wrap" ref={wrap}>
      <button
        className={`pb-btn${open ? ' on' : ''}`} aria-expanded={!!open}
        onClick={(e) => {
          // The pane bar clips its contents, so the popover is placed on the page, under the button.
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          setOpen(open ? null : { top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
        }}
        title={`Camera: brightness, colour style, white balance${env.exposureMode === 'manual' ? ' (brightness fixed)' : ''}`}
      >
        <Aperture size={13} /><span className="pb-label"> Camera</span>{env.exposureMode === 'manual' && <span className="pb-dot" aria-label="brightness fixed" />}
      </button>
      {open && createPortal(
        <div ref={pop} className="pb-pop" role="dialog" aria-label="Camera settings" style={{ top: open.top, right: open.right }}><CameraSettings /></div>,
        document.body,
      )}
    </div>
  );
}

export function CameraSettings() {
  const env = useProject((s) => s.project.environment);
  const update = useProject((s) => s.update);
  return (
    <div className="camera-settings">
      <div className="section-title">Brightness</div>
      <label className="check">
        <input type="radio" checked={env.exposureMode === 'auto'} onChange={() => update('Camera brightness', (d) => void (d.environment.exposureMode = 'auto'))} />
        Auto, like your eyes adjusting to the room
      </label>
      <label className="check">
        <input
          type="radio" checked={env.exposureMode === 'manual'}
          onChange={() => update('Camera brightness', (d) => {
            d.environment.exposureMode = 'manual';
            d.environment.ev100 = getViewport()?.stats.ev100 ?? d.environment.ev100;
          })}
        />
        Fixed, to compare options and lighting fairly
      </label>
      {env.exposureMode === 'manual' && (
        <label title="Exposure value (EV100). Lower is brighter.">
          <span className="cam-row"><span>Darker</span><span>EV {env.ev100.toFixed(1)}</span><span>Brighter</span></span>
          {/* Reversed so dragging right brightens, as people expect. */}
          <input type="range" min={0} max={14} step={0.1} value={14 - env.ev100} onChange={(e) => update('Camera brightness', (d) => void (d.environment.ev100 = 14 - Number(e.target.value)), 'ev')} />
        </label>
      )}

      <div className="section-title">Colour style</div>
      <select value={env.toneMapping} onChange={(e) => update('Colour style', (d) => void (d.environment.toneMapping = e.target.value as typeof env.toneMapping))}>
        <option value="neutral">True colours (best for choosing finishes)</option>
        <option value="agx">Bright windows (keeps detail in daylight)</option>
        <option value="aces">Cinematic (more contrast)</option>
      </select>

      <div className="section-title">White balance</div>
      <select value={env.whiteBalance === 'auto' ? 'auto' : 'manual'} onChange={(e) => update('White balance', (d) => void (d.environment.whiteBalance = e.target.value === 'auto' ? 'auto' : 6500))}>
        <option value="auto">Like your eyes (adapts to the lights)</option>
        <option value="manual">Like a camera (warm lamps look warm)</option>
      </select>
      {env.whiteBalance !== 'auto' && (
        <label>Camera white {env.whiteBalance} K
          <input type="range" min={2700} max={7500} step={100} value={env.whiteBalance} onChange={(e) => update('White balance', (d) => void (d.environment.whiteBalance = Number(e.target.value)), 'wb')} />
        </label>
      )}

      <div className="section-title">Bounce light (live view)</div>
      <label title="An approximation of light reflected off walls in the live view. Accurate mode always computes it properly.">
        <span className="cam-row"><span>None</span><span>{Math.round(env.realtimeBounce * 100)}%</span><span>Full</span></span>
        <input type="range" min={0} max={1} step={0.05} value={env.realtimeBounce} onChange={(e) => update('Bounce light', (d) => void (d.environment.realtimeBounce = Number(e.target.value)), 'bounce')} />
      </label>
    </div>
  );
}
