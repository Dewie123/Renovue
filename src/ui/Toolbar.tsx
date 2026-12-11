import { useProject } from '../model/store';
import { useUI, type Tool } from './uiStore';
import { getViewport } from './Viewport3D';
import { newProject, openProject, saveProject } from './fileio';
import { formatHour, TIME_PRESETS } from '../render/lighting';
import { useState } from 'react';
import { ExportDialog } from './ExportDialog';

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'wall', label: 'Wall', key: 'W' },
  { id: 'room', label: 'Room', key: 'R' },
  { id: 'roomLabel', label: 'Name room', key: '' },
  { id: 'door', label: 'Door', key: 'D' },
  { id: 'window', label: 'Window', key: 'N' },
  { id: 'opening', label: 'Opening', key: '' },
  { id: 'light', label: 'Light', key: 'L' },
  { id: 'electrical', label: 'Electrical', key: 'E' },
  { id: 'measure', label: 'Measure', key: 'M' },
];

export function Toolbar() {
  const ui = useUI();
  const [exportOpen, setExportOpen] = useState(false);
  const { undo, redo, past, future, project, update } = useProject();
  const dl = project.environment.daylight;
  const setDaylight = (p: Partial<typeof dl>) =>
    update('Change natural light', (d) => Object.assign(d.environment.daylight, p), 'daylight');

  return (
    <div className="toolbar">
      <div className="group">
        <span className="brand">3Drenoview</span>
        <button onClick={() => newProject(false)} title="New empty project">New</button>
        <button onClick={() => newProject(true)} title="Load the sample flat">Sample</button>
        <button onClick={openProject}>Open</button>
        <button onClick={saveProject}>Save</button>
        <button onClick={() => setExportOpen(true)} title="Quantities, cost, electrical schedule, DXF plan, PDF report">Export</button>
        {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
      </div>
      <div className="group">
        <button disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)">↶</button>
        <button disabled={!future.length} onClick={redo} title="Redo (Ctrl+Y)">↷</button>
      </div>
      <div className="group tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={ui.tool === t.id ? 'active' : ''} onClick={() => ui.setTool(t.id)} title={t.key ? `${t.label} (${t.key})` : t.label}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="group">
        <select value={ui.layout} onChange={(e) => ui.set({ layout: e.target.value as typeof ui.layout })} title="Layout">
          <option value="split">2D + 3D</option>
          <option value="plan">2D plan</option>
          <option value="3d">3D only</option>
        </select>
        <button onClick={() => getViewport()?.standardView('top')}>Top</button>
        <button onClick={() => getViewport()?.standardView('iso')}>Iso</button>
        <button onClick={() => getViewport()?.fitAll()}>Fit</button>
        <button className={ui.ortho ? 'active' : ''} onClick={() => ui.set({ ortho: !ui.ortho })} title="Orthographic / perspective">Ortho</button>
        <button className={ui.navMode === 'walk' ? 'active' : ''} onClick={() => ui.set({ navMode: ui.navMode === 'walk' ? 'orbit' : 'walk' })} title="Walk through at eye height">Walk</button>
        <button className={!ui.hideCeilings ? 'active' : ''} onClick={() => ui.set({ hideCeilings: !ui.hideCeilings })} title="Show ceilings">Ceilings</button>
        <button className={ui.cutaway ? 'active' : ''} onClick={() => ui.set({ cutaway: !ui.cutaway })} title="Cut walls at 1.2 m">Cutaway</button>
        <select value={ui.phase} onChange={(e) => ui.set({ phase: e.target.value as typeof ui.phase })} title="Show the home after renovation, before it, or what changes">
          <option value="proposed">After renovation</option>
          <option value="existing">Before (existing)</option>
          <option value="changes">Show changes</option>
        </select>
        <button className={ui.accurate ? 'active accent' : ''} onClick={() => ui.set({ accurate: !ui.accurate })} title="Path-traced render: real bounce light, soft shadows, reflections. Refines while the camera is still.">Accurate</button>
        {ui.accurate && (
          <select value={ui.accurateQuality} onChange={(e) => ui.set({ accurateQuality: e.target.value as 'draft' | 'good' | 'best' })} title="Samples per pixel before denoising">
            <option value="draft">Draft (64)</option>
            <option value="good">Good (256)</option>
            <option value="best">Best (1024)</option>
          </select>
        )}
      </div>
      <div className="group daylight">
        <label title="Natural light through the windows">
          <input type="checkbox" checked={dl.enabled} onChange={(e) => setDaylight({ enabled: e.target.checked })} /> Daylight
        </label>
        <input
          type="range" min={5} max={23} step={0.25} value={dl.hour} disabled={!dl.enabled}
          onChange={(e) => setDaylight({ hour: Number(e.target.value) })} title="Time of day"
        />
        <span className="time">{formatHour(dl.hour)}</span>
        {TIME_PRESETS.map((p) => (
          <button key={p.label} disabled={!dl.enabled} className={Math.abs(dl.hour - p.hour) < 0.01 ? 'active' : ''} onClick={() => setDaylight({ hour: p.hour })}>
            {p.label}
          </button>
        ))}
        <select value={dl.sky} disabled={!dl.enabled} onChange={(e) => setDaylight({ sky: e.target.value as 'sunny' | 'cloudy' })}>
          <option value="sunny">Sunny</option>
          <option value="cloudy">Cloudy</option>
        </select>
      </div>
    </div>
  );
}
