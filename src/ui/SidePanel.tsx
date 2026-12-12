import { useMemo, useState } from 'react';
import { surfaceMaterialId, useProject } from '../model/store';
import type { Light, Material, MaterialCategory, Project } from '../model/types';
import { FLOOR_TYPES } from '../model/presets';
import { assignMaterial, deleteSelection } from '../model/commands';
import { Pencil, Trash2 } from 'lucide-react';
import { toastUndo } from './Toast';
import { analyseLevel } from '../export/common';
import { useUI } from './uiStore';
import { MaterialTile } from './MaterialTile';
import { MaterialStudio } from './MaterialStudio';
import { ToolColumn } from './ToolColumn';
import { PresetsTab } from './PresetsTab';
import { CarpentryTab } from './CarpentryPanel';

const CATEGORY_LABELS: Record<MaterialCategory, string> = {
  paint: 'Paint', tile: 'Tiles', stone: 'Stone / quartz', timber: 'Timber', vinyl: 'Vinyl (SPC/LVT)', laminate: 'Laminate',
  wallpaper: 'Wallpaper', fabric: 'Fabric', metal: 'Metal', glass: 'Glass', concrete: 'Cement / concrete', plastic: 'Ceramic / other', other: 'Other',
};

type PanelId = 'carpentry' | 'lighting' | 'materials' | 'presets';

/**
 * Rail entries in the order a renovation is designed: the plan (Plan tools, above these), then
 * carpentry, lighting and finishes, then presets to keep and compare options. `count` puts a
 * number badge on the button (Presets: how many presets the project has).
 */
const PANELS: { id: PanelId; label: string; title: string; icon: string; count?: (p: Project) => number }[] = [
  { id: 'carpentry', label: 'Carpentry', title: 'Carpentry & built-ins', icon: 'M4 3h16v18H4zM4 12h16M12 3v9M10 7.5h.01M14 7.5h.01M10 16.5h4M7 21v1M17 21v1' },
  { id: 'lighting', label: 'Lighting', title: 'Lighting: light fittings', icon: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z' },
  { id: 'materials', label: 'Materials', title: 'Materials & finishes', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { id: 'presets', label: 'Presets', title: 'Presets: your design options', icon: 'M12 3 3 7.5l9 4.5 9-4.5L12 3zM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5', count: (p) => p.presets.length },
];

function Icon({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/**
 * Left side: a slim icon rail (always visible) plus one panel. Clicking a rail icon opens that
 * panel; clicking the open one folds the panel away to give the plan and 3D view more room.
 */
export function SidePanel() {
  const ui = useUI();
  const project = useProject((s) => s.project);
  const openId = (ui.leftPanel === 'none' || ui.leftPanel === 'library' ? null : ui.leftPanel) as PanelId | null;
  const open = PANELS.find((p) => p.id === openId);
  return (
    <div className={`sidebar${open ? '' : ' folded'}`}>
      <nav className="rail" aria-label="Tools and panels">
        {ui.layout !== '3d' && <><ToolColumn /><span className="rail-divider" /></>}
        {PANELS.map((p) => (
          <button
            key={p.id} className={`rail-btn${openId === p.id ? ' active' : ''}`} data-tour={`rail-${p.id}`}
            onClick={() => ui.set({ leftPanel: openId === p.id ? 'none' : p.id })}
            title={openId === p.id ? `Hide ${p.label.toLowerCase()}` : p.title}
            aria-pressed={openId === p.id}
          >
            {(() => { const n = p.count?.(project) ?? 0; return n > 0 ? <span className="rail-count" aria-label={`${n} presets`}>{n}</span> : null; })()}
            <Icon d={p.icon} />
            <span>{p.label}</span>
          </button>
        ))}
        <span className="rail-divider" />
        {/* Not a panel: a floating board over the views, switched on and off from here. */}
        <button
          className={`rail-btn${ui.refOpen ? ' active' : ''}`} data-tour="rail-reference"
          onClick={() => ui.set({ refOpen: !ui.refOpen })} aria-pressed={ui.refOpen} aria-label="Reference board"
          title={ui.refOpen ? 'Hide the reference board' : 'Reference board: your floor plan, reference pictures and colour scheme, kept beside your work'}
        >
          {!ui.refOpen && project.references.images.length + project.references.swatches.length > 0 && <span className="rail-dot" />}
          <Icon d="M4 5h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 13l3.5-3.5 3 3 2-2L17 16M7 19h13a1 1 0 0 0 1-1V9" />
          <span>Reference</span>
        </button>
      </nav>
      {open && (
        <section className="sidepanel" aria-label={open.title}>
          <header className="panel-head">
            <h2>{open.title}</h2>
            <button className="icon-btn" onClick={() => ui.set({ leftPanel: 'none' })} title="Hide panel">‹</button>
          </header>
          <div className="panel-body">
            {openId === 'carpentry' && <CarpentryTab />}
            {openId === 'lighting' && <LightingTab />}
            {openId === 'materials' && <MaterialsTab />}
            {openId === 'presets' && <PresetsTab />}
          </div>
        </section>
      )}
    </div>
  );
}

function MaterialsTab() {
  const project = useProject((s) => s.project);
  const sel = useUI((s) => s.selection);
  const [filter, setFilter] = useState('');
  const [studio, setStudio] = useState<Material | 'new' | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const ui = useUI();
  const targetKey = sel?.type === 'surface' || (sel?.type === 'builtin' && sel.key) ? sel.key : sel?.type === 'room' ? `room:${sel.id}:floor` : sel?.type === 'skirting' ? `room:${sel.id}:skirting` : undefined;
  const isFloor = targetKey?.endsWith(':floor');
  const current = targetKey ? surfaceMaterialId(project, targetKey) : undefined;
  const mats = Object.values(project.materials).filter((m) => !filter || m.name.toLowerCase().includes(filter.toLowerCase()));
  const groups = useMemo(() => {
    if (isFloor) {
      return FLOOR_TYPES.map((ft) => ({ label: ft.label, items: mats.filter((m) => (ft.categories as readonly string[]).includes(m.category)) }));
    }
    const by = new Map<MaterialCategory, Material[]>();
    for (const m of mats) {
      if (!by.has(m.category)) by.set(m.category, []);
      by.get(m.category)!.push(m);
    }
    return [...by.entries()].map(([c, items]) => ({ label: CATEGORY_LABELS[c], items }));
  }, [mats, isFloor]);

  const searching = filter.trim().length > 0;
  return (
    <div className="materials-panel">
      <div className="panel-sticky">
        <div className={`target-chip${targetKey ? ' on' : ''}`}>
          {targetKey ? (
            <>
              <span className="target-label">Applying to</span>
              <b>{describeKey(targetKey, project)}</b>
              <button className="icon-btn" onClick={() => ui.select(null)} title="Clear selection">✕</button>
            </>
          ) : (
            <span>Pick a wall face, floor or ceiling (or a room in the plan), then click a finish.</span>
          )}
        </div>
        <div className="search-row">
          <input type="search" placeholder="Search finishes…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button className="primary" onClick={() => setStudio('new')} title="Create a material from a photo of the real product">+ Photo</button>
        </div>
      </div>
      {groups.map((g) => g.items.length ? (
        <details key={g.label} className="mat-group" open={searching || !collapsed.has(g.label)}>
          <summary
            onClick={(e) => {
              e.preventDefault();
              if (searching) return;
              setCollapsed((c) => { const n = new Set(c); if (n.has(g.label)) n.delete(g.label); else n.add(g.label); return n; });
            }}
          >
            <span>{g.label}</span>
            <span className="count">{g.items.length}</span>
          </summary>
          <div className="mat-grid">
            {g.items.map((m) => (
              <MaterialTile
                key={m.id} m={m} active={current === m.id} canApply={!!targetKey}
                onApply={() => targetKey && assignMaterial(targetKey, m.id)}
                onEdit={() => setStudio(m)}
              />
            ))}
          </div>
        </details>
      ) : null)}
      {searching && groups.every((g) => !g.items.length) && <div className="hint">No finishes match “{filter}”.</div>}
      {studio && <MaterialStudio initial={studio === 'new' ? null : studio} onClose={() => setStudio(null)} applyTo={targetKey} />}
    </div>
  );
}

export function describeKey(key: string, project = useProject.getState().project) {
  const [kind, id, part] = key.split(':');
  if (kind === 'room') return `${project.rooms[id]?.name ?? 'room'} ${part}`;
  if (kind === 'wall') return `wall face (${part === 'L' ? 'side A' : 'side B'})`;
  if (kind === 'builtin') return `${project.builtins?.[id]?.name || 'built-in'} – ${part}`;
  return key;
}


const LIGHT_KINDS: { v: string; label: string }[] = [
  { v: 'downlight', label: 'Downlight' }, { v: 'spot', label: 'Spotlight' }, { v: 'track', label: 'Track spot' },
  { v: 'pendant', label: 'Pendant' }, { v: 'ceiling', label: 'Ceiling light' }, { v: 'wall', label: 'Wall light' }, { v: 'lamp', label: 'Lamp' },
];

/**
 * Lighting: the light fittings, a design decision like a tile or a cabinet. How the 3D picture
 * is exposed (brightness, colour style, white balance) is a camera setting and lives on the 3D
 * view's Camera button instead.
 */
function LightingTab() {
  const { project, update } = useProject();
  const ui = useUI();
  const lights = Object.values(project.lights).filter((l) => l.levelId === ui.levelId);
  const total = lights.reduce((s, l) => s + (l.on ? l.lumens * l.dimmer : 0), 0);

  // Fittings grouped by the room they are in, with the light output per m² as a brightness guide.
  const groups = useMemo(() => {
    let lp: ReturnType<typeof analyseLevel> | null = null;
    try { lp = analyseLevel(project, ui.levelId); } catch { /* a half-drawn plan: list ungrouped */ }
    const by = new Map<string, { name: string; area: number; items: typeof lights }>();
    for (const l of lights) {
      const r = lp?.roomAt(l.position);
      const key = r?.id ?? '';
      if (!by.has(key)) {
        const area = r ? lp!.rooms.find((x) => x.room.id === r.id)?.outline.areaM2 ?? 0 : 0;
        by.set(key, { name: r?.name ?? 'Not in a room', area, items: [] });
      }
      by.get(key)!.items.push(l);
    }
    return [...by.entries()].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : 0)).map(([, g]) => g);
  }, [project, ui.levelId, lights]);

  return (
    <div className="lighting-panel">
      <div className="hint">
        {ui.tool === 'light'
          ? <>Click in the plan to place a <b>{LIGHT_KINDS.find((k) => k.v === ui.lightKind)?.label.toLowerCase()}</b>. Click a fitting to select or drag it.</>
          : <>Choose a fitting below (or press L) to place more.</>}
        {' '}To change how bright the 3D picture looks, use Camera in the 3D view.
      </div>
      <label>Fitting to place
        <select value={ui.lightKind} onChange={(e) => ui.set({ lightKind: e.target.value as typeof ui.lightKind, tool: 'light' })}>
          {LIGHT_KINDS.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}
        </select>
      </label>
      <div className="section">
        <div className="section-title">
          {lights.length} fitting{lights.length === 1 ? '' : 's'} · {Math.round(total).toLocaleString()} lm on
        </div>
        {lights.length > 0 && (
          <div className="row">
            <button onClick={() => update('All lights on', (d) => Object.values(d.lights).forEach((l) => (l.on = true)))}>All on</button>
            <button onClick={() => update('All lights off', (d) => Object.values(d.lights).forEach((l) => (l.on = false)))}>All off</button>
          </div>
        )}
        {lights.length === 0 && <div className="hint">No fittings on this level yet.</div>}
      </div>
      {groups.map((g) => {
        const on = g.items.reduce((s, l) => s + (l.on ? l.lumens * l.dimmer : 0), 0);
        return (
          <div key={g.name} className="section light-room">
            <div className="section-title">
              <span>{g.name}</span>
              <span className="count" title="Light output on, per square metre of floor. Living rooms usually want about 150–300, bedrooms 100–200, kitchens and bathrooms 300 or more.">
                {g.area > 0 ? `${Math.round(on / g.area)} lm/m²` : `${Math.round(on)} lm`}
              </span>
            </div>
            {g.items.map((l) => <LightRow key={l.id} l={l} active={ui.selection?.id === l.id} />)}
          </div>
        );
      })}
    </div>
  );
}

/**
 * One fitting in the Lighting list: on/off, its name (double-click or the pencil to rename; an
 * unnamed fitting shows its type), output and colour, and delete. Clicking the row selects it.
 */
function LightRow({ l, active }: { l: Light; active: boolean }) {
  const update = useProject((s) => s.update);
  const select = useUI((s) => s.select);
  const [renaming, setRenaming] = useState(false);
  const typeLabel = LIGHT_KINDS.find((k) => k.v === l.kind)?.label ?? l.kind;
  const [name, setName] = useState(l.name);
  const commit = () => {
    setRenaming(false);
    if (name.trim() !== l.name) update('Rename light', (d) => void (d.lights[l.id].name = name.trim()));
  };
  return (
    <div className={`list-item light-row${active ? ' active' : ''}`} onClick={() => { if (!renaming) select({ type: 'light', id: l.id }); }}>
      <input
        type="checkbox" checked={l.on} title={l.on ? 'Switch off' : 'Switch on'}
        onClick={(e) => e.stopPropagation()} onChange={(e) => update('Toggle light', (d) => void (d.lights[l.id].on = e.target.checked))}
      />
      {renaming ? (
        <input
          autoFocus className="light-rename" value={name} placeholder={typeLabel} aria-label="Light name"
          onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} onChange={(e) => setName(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setName(l.name); setRenaming(false); } }}
        />
      ) : (
        <span className="light-text" onDoubleClick={(e) => { e.stopPropagation(); setName(l.name); setRenaming(true); }} title="Double-click to rename">
          <span className="light-name">{l.name || typeLabel}</span>
          <span className="light-meta">{l.name ? `${typeLabel} · ` : ''}{l.lumens} lm · {l.cct} K</span>
        </span>
      )}
      <button className="icon-btn light-act" title="Rename" aria-label="Rename light" onClick={(e) => { e.stopPropagation(); setName(l.name); setRenaming(true); }}><Pencil size={13} /></button>
      <button
        className="icon-btn light-act danger" title="Delete this fitting" aria-label="Delete light"
        onClick={(e) => {
          e.stopPropagation();
          if (useUI.getState().selection?.id === l.id) select(null);
          deleteSelection({ type: 'light', id: l.id });
          toastUndo(`Deleted ${l.name || typeLabel.toLowerCase()}`);
        }}
      ><Trash2 size={13} /></button>
    </div>
  );
}
