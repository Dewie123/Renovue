import { useProject } from '../model/store';
import { deleteSelection } from '../model/commands';
import { useUI, type Tool } from './uiStore';
import { getViewport } from './Viewport3D';
import { newProject, openProject, saveProject } from './fileio';
import { formatHour, TIME_PRESETS } from '../render/lighting';
import { useEffect, useRef, useState } from 'react';
import { ExportDialog } from './ExportDialog';

const TOOLS: { id: Tool; label: string; key: string; group: 'select' | 'build' | 'place' | 'annotate' }[] = [
  { id: 'select', label: 'Select / move', key: 'V', group: 'select' },
  { id: 'wall', label: 'Wall', key: 'W', group: 'build' },
  { id: 'room', label: 'Room (rectangle)', key: 'R', group: 'build' },
  { id: 'door', label: 'Door', key: 'D', group: 'place' },
  { id: 'window', label: 'Window', key: 'N', group: 'place' },
  { id: 'opening', label: 'Opening (no leaf)', key: '', group: 'place' },
  { id: 'light', label: 'Light fitting', key: 'L', group: 'place' },
  { id: 'electrical', label: 'Electrical point', key: 'E', group: 'place' },
  { id: 'roomLabel', label: 'Name room', key: '', group: 'annotate' },
  { id: 'measure', label: 'Measure', key: 'M', group: 'annotate' },
];

/** A menu entry: an action, a check/radio toggle, a heading or a separator. */
type Item =
  | { sep: true }
  | { heading: string }
  | { label: string; onClick: () => void; shortcut?: string; checked?: boolean; radio?: boolean; disabled?: boolean; title?: string };

type MenuDef = { id: string; label: string; items: Item[] };

export function Toolbar() {
  const ui = useUI();
  const [exportOpen, setExportOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const { undo, redo, past, future, project, update } = useProject();
  const dl = project.environment.daylight;
  const setDaylight = (p: Partial<typeof dl>) =>
    update('Change natural light', (d) => Object.assign(d.environment.daylight, p), 'daylight');

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!barRef.current?.contains(e.target as Node)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [open]);

  const tool = (g: (typeof TOOLS)[number]['group']): Item[] =>
    TOOLS.filter((t) => t.group === g).map((t) => ({
      label: t.label, shortcut: t.key || undefined, radio: true, checked: ui.tool === t.id, onClick: () => ui.setTool(t.id),
    }));

  // Menus follow the layout: 3D-only controls disappear with the 3D view, and drawing tools
  // (which work in the plan) disappear when only the 3D view is open.
  const has2d = ui.layout !== '3d';
  const has3d = ui.layout !== 'plan';

  const allMenus: (MenuDef & { show?: boolean })[] = [
    {
      id: 'file', label: 'File', items: [
        { label: 'New empty project', onClick: () => newProject(false) },
        { label: 'Open sample flat', onClick: () => newProject(true) },
        { sep: true },
        { label: 'Open…', shortcut: 'Ctrl+O', onClick: openProject },
        { label: 'Save', shortcut: 'Ctrl+S', onClick: saveProject },
        { sep: true },
        { label: 'Export…', onClick: () => setExportOpen(true), title: 'Quantities, cost, electrical schedule, DXF plan, PDF report' },
      ],
    },
    {
      id: 'edit', label: 'Edit', items: [
        { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !past.length, onClick: undo },
        { label: 'Redo', shortcut: 'Ctrl+Y', disabled: !future.length, onClick: redo },
        { sep: true },
        { label: 'Delete selection', shortcut: 'Del', disabled: !ui.selection, onClick: () => { deleteSelection(ui.selection); ui.select(null); } },
        { label: 'Deselect', shortcut: 'Esc', disabled: !ui.selection, onClick: () => ui.select(null) },
      ],
    },
    {
      id: 'draw', label: 'Draw', show: has2d, items: [
        ...tool('select'),
        { heading: 'Structure' }, ...tool('build'),
        { heading: 'Place on walls & ceilings' }, ...tool('place'),
        { heading: 'Annotate' }, ...tool('annotate'),
      ],
    },
    {
      id: 'view', label: 'View', items: [
        { heading: 'Layout' },
        { label: '2D plan + 3D', radio: true, checked: ui.layout === 'split', onClick: () => ui.set({ layout: 'split' }) },
        { label: '2D plan only', radio: true, checked: ui.layout === 'plan', onClick: () => ui.set({ layout: 'plan' }) },
        { label: '3D only', radio: true, checked: ui.layout === '3d', onClick: () => ui.set({ layout: '3d' }) },
        ...(has3d ? [
          { heading: '3D camera' },
          { label: 'Top view', onClick: () => getViewport()?.standardView('top') },
          { label: 'Isometric view', onClick: () => getViewport()?.standardView('iso') },
          { label: 'Fit all', onClick: () => getViewport()?.fitAll() },
          { label: 'Orthographic', checked: ui.ortho, onClick: () => ui.set({ ortho: !ui.ortho }) },
          { label: 'Walk at eye height', checked: ui.navMode === 'walk', onClick: () => ui.set({ navMode: ui.navMode === 'walk' ? 'orbit' : 'walk' }) },
          { heading: '3D show' },
          { label: 'Ceilings', checked: !ui.hideCeilings, onClick: () => ui.set({ hideCeilings: !ui.hideCeilings }) },
          { label: 'Cutaway walls at 1.2 m', checked: ui.cutaway, onClick: () => ui.set({ cutaway: !ui.cutaway }) },
        ] as Item[] : []),
      ],
    },
    {
      id: 'render', label: 'Render', show: has3d, items: [
        { heading: 'Show the home' },
        { label: 'After renovation', radio: true, checked: ui.phase === 'proposed', onClick: () => ui.set({ phase: 'proposed' }) },
        { label: 'Before (existing)', radio: true, checked: ui.phase === 'existing', onClick: () => ui.set({ phase: 'existing' }) },
        { label: 'Show changes (demolish / build)', radio: true, checked: ui.phase === 'changes', onClick: () => ui.set({ phase: 'changes' }) },
        { heading: 'Quality' },
        { label: 'Accurate (path-traced)', checked: ui.accurate, onClick: () => ui.set({ accurate: !ui.accurate }), title: 'Real bounce light, soft shadows, reflections. Refines while the camera is still.' },
        { label: 'Draft — 64 samples', radio: true, checked: ui.accurateQuality === 'draft', disabled: !ui.accurate, onClick: () => ui.set({ accurateQuality: 'draft' }) },
        { label: 'Good — 256 samples', radio: true, checked: ui.accurateQuality === 'good', disabled: !ui.accurate, onClick: () => ui.set({ accurateQuality: 'good' }) },
        { label: 'Best — 1024 samples', radio: true, checked: ui.accurateQuality === 'best', disabled: !ui.accurate, onClick: () => ui.set({ accurateQuality: 'best' }) },
      ],
    },
    {
      id: 'light', label: 'Daylight', show: has3d, items: [
        { label: 'Natural light through windows', checked: dl.enabled, onClick: () => setDaylight({ enabled: !dl.enabled }) },
        { heading: 'Time of day' },
        ...TIME_PRESETS.map((p): Item => ({
          label: `${p.label} (${formatHour(p.hour)})`, radio: true, disabled: !dl.enabled,
          checked: Math.abs(dl.hour - p.hour) < 0.01, onClick: () => setDaylight({ hour: p.hour }),
        })),
        { heading: 'Sky' },
        { label: 'Sunny', radio: true, checked: dl.sky === 'sunny', disabled: !dl.enabled, onClick: () => setDaylight({ sky: 'sunny' }) },
        { label: 'Cloudy', radio: true, checked: dl.sky === 'cloudy', disabled: !dl.enabled, onClick: () => setDaylight({ sky: 'cloudy' }) },
      ],
    },
  ];

  const menus = allMenus.filter((m) => m.show !== false);
  const activeTool = TOOLS.find((t) => t.id === ui.tool);

  return (
    <div className="toolbar menubar" ref={barRef}>
      <span className="brand">3Drenoview</span>
      <nav className="menus">
        {menus.map((m) => (
          <div key={m.id} className="menu">
            <button
              className={`menu-title${open === m.id ? ' open' : ''}`}
              onClick={() => setOpen(open === m.id ? null : m.id)}
              onPointerEnter={() => open && open !== m.id && setOpen(m.id)}
            >{m.label}</button>
            {open === m.id && (
              <div className="menu-list" role="menu">
                {m.items.map((it, i) => {
                  if ('sep' in it) return <div key={i} className="menu-sep" />;
                  if ('heading' in it) return <div key={i} className="menu-heading">{it.heading}</div>;
                  return (
                    <button
                      key={i} role="menuitem" className="menu-item" disabled={it.disabled} title={it.title}
                      onClick={() => { it.onClick(); setOpen(null); }}
                    >
                      <span className="mark">{it.checked ? (it.radio ? '●' : '✓') : ''}</span>
                      <span className="label">{it.label}</span>
                      {it.shortcut && <span className="shortcut">{it.shortcut}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </nav>

      {/* Always-visible essentials: undo/redo, current tool, render mode, time of day. */}
      <div className="quick">
        <button disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)">↶</button>
        <button disabled={!future.length} onClick={redo} title="Redo (Ctrl+Y)">↷</button>
        {has2d && (
          <span className="chip" title="Current drawing tool — change it in the Draw menu or with its key">
            {activeTool?.label ?? ui.tool}{activeTool?.key ? <kbd>{activeTool.key}</kbd> : null}
          </span>
        )}
      </div>
      {has3d && <div className="quick daylight">
        <label title="Natural light through the windows">
          <input type="checkbox" checked={dl.enabled} onChange={(e) => setDaylight({ enabled: e.target.checked })} /> ☀
        </label>
        <input
          type="range" min={5} max={23} step={0.25} value={dl.hour} disabled={!dl.enabled}
          onChange={(e) => setDaylight({ hour: Number(e.target.value) })} title="Time of day (presets in the Daylight menu)"
        />
        <span className="time">{formatHour(dl.hour)}</span>
      </div>}
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
    </div>
  );
}
