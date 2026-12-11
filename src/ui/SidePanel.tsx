import { NumberField } from './NumberField';
import { useMemo, useState } from 'react';
import { newId, surfaceMaterialId, useProject } from '../model/store';
import type { Material, MaterialCategory } from '../model/types';
import { FLOOR_TYPES } from '../model/presets';
import { assignMaterial } from '../model/commands';
import { useUI } from './uiStore';
import { MaterialSwatch } from './MaterialSwatch';
import { getViewport } from './Viewport3D';
import { MaterialStudio } from './MaterialStudio';
import { ChecksTab } from './ChecksTab';
import { checkProject } from '../model/rules';

const CATEGORY_LABELS: Record<MaterialCategory, string> = {
  paint: 'Paint', tile: 'Tiles', stone: 'Stone / quartz', timber: 'Timber', vinyl: 'Vinyl (SPC/LVT)', laminate: 'Laminate',
  wallpaper: 'Wallpaper', fabric: 'Fabric', metal: 'Metal', glass: 'Glass', concrete: 'Cement / concrete', plastic: 'Ceramic / other', other: 'Other',
};

type PanelId = 'materials' | 'schemes' | 'lighting' | 'views' | 'checks';

/** Rail entries: one icon per panel (24×24 stroke icons, currentColor). */
const PANELS: { id: PanelId; label: string; title: string; icon: string }[] = [
  { id: 'materials', label: 'Materials', title: 'Materials & finishes', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { id: 'schemes', label: 'Schemes', title: 'Design schemes', icon: 'M12 3a9 9 0 1 0 0 18c1.2 0 1.6-.9 1.2-1.8-.5-1-.1-2.2 1.3-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10zM7.5 12.5h.01M9.5 8h.01M14.5 8h.01M16.5 12h.01' },
  { id: 'lighting', label: 'Lighting', title: 'Lighting & exposure', icon: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z' },
  { id: 'views', label: 'Views', title: 'Saved camera views', icon: 'M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
  { id: 'checks', label: 'Checks', title: 'Design checks', icon: 'M9 12l2 2 4-4M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z' },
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
  const issues = useMemo(() => checkProject(project, ui.levelId), [project, ui.levelId]);
  const badge = issues.filter((i) => i.severity !== 'info').length;
  const openId = (ui.leftPanel === 'none' || ui.leftPanel === 'library' ? null : ui.leftPanel) as PanelId | null;
  const open = PANELS.find((p) => p.id === openId);
  return (
    <div className={`sidebar${open ? '' : ' folded'}`}>
      <nav className="rail" aria-label="Panels">
        {PANELS.map((p) => (
          <button
            key={p.id} className={`rail-btn${openId === p.id ? ' active' : ''}`}
            onClick={() => ui.set({ leftPanel: openId === p.id ? 'none' : p.id })}
            title={openId === p.id ? `Hide ${p.label.toLowerCase()}` : p.title}
            aria-pressed={openId === p.id}
          >
            <Icon d={p.icon} />
            <span>{p.label}</span>
            {p.id === 'checks' && badge > 0 && <i className="rail-badge">{badge}</i>}
          </button>
        ))}
      </nav>
      {open && (
        <section className="sidepanel" aria-label={open.title}>
          <header className="panel-head">
            <h2>{open.title}</h2>
            <button className="icon-btn" onClick={() => ui.set({ leftPanel: 'none' })} title="Hide panel">‹</button>
          </header>
          <div className="panel-body">
            {openId === 'materials' && <MaterialsTab />}
            {openId === 'schemes' && <SchemesTab />}
            {openId === 'lighting' && <LightingTab />}
            {openId === 'views' && <ViewsTab />}
            {openId === 'checks' && <ChecksTab />}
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
  const targetKey = sel?.type === 'surface' || (sel?.type === 'builtin' && sel.key) ? sel.key : sel?.type === 'room' ? `room:${sel.id}:floor` : undefined;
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
              <button
                key={m.id}
                className={`mat-item ${current === m.id ? 'active' : ''}`}
                onClick={() => targetKey && assignMaterial(targetKey, m.id)}
                onDoubleClick={() => setStudio(m)}
                title={`${m.name}${m.sizeW && m.pattern !== 'none' ? ` · ${m.sizeW}×${m.sizeH} mm` : ''}\nDouble-click to edit`}
              >
                <MaterialSwatch m={m} size={64} />
                <span className="mat-name">{m.name}</span>
              </button>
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

function SchemesTab() {
  const { project, update } = useProject();
  return (
    <div>
      <div className="hint">A scheme is a complete set of finishes. Switch between schemes to compare options on the same home.</div>
      {project.schemes.map((s) => (
        <div key={s.id} className={`list-item ${s.id === project.activeSchemeId ? 'active' : ''}`}>
          <input
            value={s.name}
            onChange={(e) => update('Rename scheme', (d) => void (d.schemes.find((x) => x.id === s.id)!.name = e.target.value), `scheme-name-${s.id}`)}
          />
          <button onClick={() => update('Switch scheme', (d) => void (d.activeSchemeId = s.id))} disabled={s.id === project.activeSchemeId}>
            {s.id === project.activeSchemeId ? 'Active' : 'Show'}
          </button>
          <button
            onClick={() => update('Duplicate scheme', (d) => {
              const id = newId('scheme');
              d.schemes.push({ id, name: `${s.name} copy`, surfaces: { ...s.surfaces } });
              d.activeSchemeId = id;
            })}
          >Duplicate</button>
          {project.schemes.length > 1 && (
            <button onClick={() => update('Delete scheme', (d) => {
              d.schemes = d.schemes.filter((x) => x.id !== s.id);
              if (d.activeSchemeId === s.id) d.activeSchemeId = d.schemes[0].id;
            })}>✕</button>
          )}
        </div>
      ))}
      <PaletteTool />
    </div>
  );
}

/** Apply one paint to every wall face of the home (or a room) in one click. */
function PaletteTool() {
  const { project, update } = useProject();
  const paints = Object.values(project.materials).filter((m) => m.category === 'paint');
  const [paint, setPaint] = useState(paints[0]?.id ?? '');
  const [ceil, setCeil] = useState('paint-ceiling');
  const apply = () => {
    update('Apply palette', (d) => {
      const s = d.schemes.find((x) => x.id === d.activeSchemeId)!;
      for (const w of Object.values(d.walls)) {
        for (const side of ['L', 'R']) {
          const key = `wall:${w.id}:${side}`;
          const cur = s.surfaces[key];
          const curMat = cur ? d.materials[cur] : undefined;
          if (!curMat || curMat.category === 'paint') s.surfaces[key] = paint;
        }
      }
      for (const r of Object.values(d.rooms)) s.surfaces[`room:${r.id}:ceiling`] = ceil;
    });
  };
  return (
    <div className="section">
      <div className="section-title">Whole-home paint</div>
      <label>Walls <select value={paint} onChange={(e) => setPaint(e.target.value)}>{paints.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Ceilings <select value={ceil} onChange={(e) => setCeil(e.target.value)}>{paints.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <button onClick={apply}>Apply to all painted walls</button>
      <div className="hint">Tiled or panelled walls keep their finish.</div>
    </div>
  );
}

function LightingTab() {
  const { project, update } = useProject();
  const ui = useUI();
  const env = project.environment;
  const lights = Object.values(project.lights).filter((l) => l.levelId === ui.levelId);
  const total = lights.reduce((s, l) => s + (l.on ? l.lumens * l.dimmer : 0), 0);
  return (
    <div>
      <div className="section">
        <div className="section-title">Exposure</div>
        <label>
          <input type="radio" checked={env.exposureMode === 'auto'} onChange={() => update('Exposure', (d) => void (d.environment.exposureMode = 'auto'))} /> Eye adaptation (auto)
        </label>
        <label>
          <input type="radio" checked={env.exposureMode === 'manual'} onChange={() => update('Exposure', (d) => {
            d.environment.exposureMode = 'manual';
            d.environment.ev100 = getViewport()?.stats.ev100 ?? d.environment.ev100;
          })} /> Locked (compare schemes fairly)
        </label>
        {env.exposureMode === 'manual' && (
          <label>EV {env.ev100.toFixed(1)}
            <input type="range" min={0} max={14} step={0.1} value={env.ev100} onChange={(e) => update('Exposure', (d) => void (d.environment.ev100 = Number(e.target.value)), 'ev')} />
          </label>
        )}
        <label>Tone mapping
          <select value={env.toneMapping} onChange={(e) => update('Tone mapping', (d) => void (d.environment.toneMapping = e.target.value as typeof env.toneMapping))}>
            <option value="neutral">Neutral (true colours)</option>
            <option value="agx">AgX (bright windows)</option>
            <option value="aces">ACES (filmic)</option>
          </select>
        </label>
        <label>White balance
          <select value={env.whiteBalance === 'auto' ? 'auto' : 'manual'} onChange={(e) => update('White balance', (d) => void (d.environment.whiteBalance = e.target.value === 'auto' ? 'auto' : 6500))}>
            <option value="auto">Eye (adapts to the lights)</option>
            <option value="manual">Camera (fixed white point)</option>
          </select>
        </label>
        {env.whiteBalance !== 'auto' && (
          <label>Camera white {env.whiteBalance} K
            <input type="range" min={2700} max={7500} step={100} value={env.whiteBalance} onChange={(e) => update('White balance', (d) => void (d.environment.whiteBalance = Number(e.target.value)), 'wb')} />
          </label>
        )}
        <label>Real-time bounce light {Math.round(env.realtimeBounce * 100)}%
          <input type="range" min={0} max={1} step={0.05} value={env.realtimeBounce} onChange={(e) => update('Bounce', (d) => void (d.environment.realtimeBounce = Number(e.target.value)), 'bounce')} />
        </label>
      </div>
      <div className="section">
        <div className="section-title">Natural light</div>
        <label>Home faces (north offset °)
          <NumberField value={env.daylight.northAngle} step={15} onCommit={(v) => update('North', (d) => void (d.environment.daylight.northAngle = v), 'north')} />
        </label>
        <div className="hint">Use the Daylight slider in the toolbar for the time of day.</div>
      </div>
      <div className="section">
        <div className="section-title">Fixtures ({lights.length}) · {Math.round(total).toLocaleString()} lm on</div>
        <div className="row">
          <select value={ui.lightKind} onChange={(e) => ui.set({ lightKind: e.target.value as typeof ui.lightKind })}>
            <option value="downlight">Downlight</option><option value="spot">Spotlight</option><option value="track">Track spot</option>
            <option value="pendant">Pendant</option><option value="ceiling">Ceiling light</option><option value="wall">Wall light</option>
            <option value="lamp">Lamp</option>
          </select>
          <button onClick={() => ui.setTool('light')}>Place</button>
        </div>
        <button onClick={() => update('All lights on', (d) => Object.values(d.lights).forEach((l) => (l.on = true)))}>All on</button>
        <button onClick={() => update('All lights off', (d) => Object.values(d.lights).forEach((l) => (l.on = false)))}>All off</button>
        {lights.map((l) => (
          <div key={l.id} className={`list-item ${ui.selection?.id === l.id ? 'active' : ''}`} onClick={() => ui.select({ type: 'light', id: l.id })}>
            <input type="checkbox" checked={l.on} onClick={(e) => e.stopPropagation()} onChange={(e) => update('Toggle light', (d) => void (d.lights[l.id].on = e.target.checked))} />
            <span>{l.name || l.kind} · {l.lumens} lm · {l.cct} K</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ViewsTab() {
  const { project, update } = useProject();
  return (
    <div>
      <div className="hint">Save camera positions to compare the same shot across schemes and times of day.</div>
      <button onClick={() => {
        const vp = getViewport();
        if (!vp) return;
        const s = vp.getCameraState();
        const name = prompt('View name', `View ${project.views.length + 1}`);
        if (!name) return;
        update('Save view', (d) => void d.views.push({ id: newId('view'), name, ...s }));
      }}>Save current view</button>
      {project.views.map((v) => (
        <div key={v.id} className="list-item">
          <span>{v.name}</span>
          <button onClick={() => getViewport()?.setCameraState(v)}>Go</button>
          <button onClick={() => update('Delete view', (d) => void (d.views = d.views.filter((x) => x.id !== v.id)))}>✕</button>
        </div>
      ))}
    </div>
  );
}
