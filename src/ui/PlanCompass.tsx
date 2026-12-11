// The compass on the plan: shows where north is and lets you turn it, which sets the way the home
// faces. The sun's path in the 3D view follows from it (morning sun comes from the east). A small
// sun on the ring shows where the sun is at the time of day chosen in the 3D view's Camera menu.
import { useRef } from 'react';
import { useProject } from '../model/store';
import { compassPoint, sunPosition } from '../render/daylight';

const norm = (a: number) => ((a % 360) + 360) % 360;

export function PlanCompass() {
  const day = useProject((s) => s.project.daylight);
  const update = useProject((s) => s.update);
  const ref = useRef<HTMLDivElement>(null);
  const north = norm(day.northAngle);
  const set = (deg: number) => {
    const v = norm(Math.round(deg));
    if (v !== north) update('Home facing', (d) => void (d.daylight.northAngle = v), 'north');
  };
  const fromPointer = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const a = (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
    // Snaps to every 5°, and firmly to the four sides of the plan; hold Shift for any angle.
    if (e.shiftKey) return a;
    const five = Math.round(a / 5) * 5;
    const quarter = Math.round(a / 90) * 90;
    return Math.abs(a - quarter) < 6 ? quarter : five;
  };
  const sun = sunPosition(day.hour);
  const sunAt = ((sun.azimuth + north) * Math.PI) / 180;
  const top = compassPoint(-north);
  return (
    <div
      ref={ref} className="plan-compass" role="slider" tabIndex={0}
      aria-label="North direction" aria-valuemin={0} aria-valuemax={359} aria-valuenow={north}
      aria-valuetext={`The top of the plan faces ${top}`}
      title={`Compass: drag the needle to where north is. Now the top of the plan faces ${top}. Double-click to put north at the top.`}
      onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); set(fromPointer(e)); }}
      onPointerMove={(e) => { if (e.buttons & 1) set(fromPointer(e)); }}
      onDoubleClick={(e) => { e.stopPropagation(); set(0); }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); set(north - (e.shiftKey ? 1 : 5)); }
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); set(north + (e.shiftKey ? 1 : 5)); }
      }}
    >
      <svg viewBox="-32 -32 64 64" aria-hidden="true">
        <circle className="ring" r={24} />
        {[0, 90, 180, 270].map((a) => <line key={a} className="tick" y1={-24} y2={-20} transform={`rotate(${a + north})`} />)}
        <g transform={`rotate(${north})`}>
          <path className="needle-n" d="M0 -19 L5 0 L-5 0 Z" />
          <path className="needle-s" d="M0 19 L5 0 L-5 0 Z" />
          <text className="n" y={-26} transform={`rotate(${-north} 0 -26)`}>N</text>
        </g>
        {sun.altitude > 0 && <circle className="sun" r={3.2} cx={Math.sin(sunAt) * 24} cy={-Math.cos(sunAt) * 24} />}
      </svg>
    </div>
  );
}
