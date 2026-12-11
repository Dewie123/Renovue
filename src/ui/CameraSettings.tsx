// Camera settings for the 3D view: how the picture is exposed, not what is in the home. They sit
// on the 3D view's own bar (a "Camera" button with a small popover), next to the picture they
// change. Light fittings are a design decision and live in the Lighting panel.
//
// They are saved with the project but are not part of a design preset: switching presets keeps
// them, so options are compared under the same exposure.
//
// The popover also holds the daylight: time of day and weather. Those are part of the design (a
// preset keeps its own), but they are set here because this is where you decide how the picture
// looks. Which way the home faces is set with the compass on the plan.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Aperture } from 'lucide-react';
import { useProject } from '../model/store';
import { getViewport } from './Viewport3D';
import { compassPoint, formatHour, sunPosition, TIME_PRESETS, WEATHER_LABEL } from '../render/daylight';
import type { Weather } from '../model/types';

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
        title={`Camera: time of day, weather, brightness, colour style, white balance${env.exposureMode === 'manual' ? ' (brightness fixed)' : ''}`}
      >
        <Aperture size={13} /><span className="pb-label"> Camera</span>{env.exposureMode === 'manual' && <span className="pb-dot" aria-label="brightness fixed" />}
      </button>
      {open && createPortal(
        <div ref={pop} className="pb-pop" role="dialog" aria-label="Daylight and camera settings" style={{ top: open.top, right: open.right }}><CameraSettings /></div>,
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
      <DaylightSettings />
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
    </div>
  );
}

/** Time of day and weather. Saved with the preset being worked on. */
function DaylightSettings() {
  const day = useProject((s) => s.project.daylight);
  const update = useProject((s) => s.update);
  const sun = sunPosition(day.hour);
  const where = sun.altitude > 0
    ? `Sun in the ${compassPoint(sun.azimuth)}, ${sun.altitude > 60 ? 'high overhead' : sun.altitude > 25 ? 'well up' : 'low'}`
    : sun.altitude > -6 ? 'Dusk: the sky is still faintly lit' : 'Night: the home is lit by its fittings';
  return (
    <>
      <div className="section-title">Time of day</div>
      <label title="Drag to move the sun across the sky. After sunset the home is lit by its light fittings only.">
        <span className="cam-row"><span>{formatHour(day.hour)}</span><span>{where}</span></span>
        <input
          type="range" min={5} max={23} step={0.25} value={Math.min(23, Math.max(5, day.hour))} aria-label="Time of day"
          onChange={(e) => update('Time of day', (d) => void (d.daylight.hour = Number(e.target.value)), 'daylight-hour')}
        />
      </label>
      <div className="chip-row day-chips">
        {TIME_PRESETS.map((p) => (
          <button key={p.label} className={`chip${Math.abs(day.hour - p.hour) < 0.01 ? ' on' : ''}`} onClick={() => update('Time of day', (d) => void (d.daylight.hour = p.hour))}>{p.label}</button>
        ))}
      </div>
      <div className="section-title">Weather</div>
      <div className="chip-row day-chips">
        {(Object.keys(WEATHER_LABEL) as Weather[]).map((w) => (
          <button key={w} className={`chip${day.weather === w ? ' on' : ''}`} onClick={() => update('Weather', (d) => void (d.daylight.weather = w))}>{WEATHER_LABEL[w]}</button>
        ))}
      </div>
      <div className="cam-note">Saved with this preset. Set which way the home faces with the compass on the plan.</div>
    </>
  );
}
