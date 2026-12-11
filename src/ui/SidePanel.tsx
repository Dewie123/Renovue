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

const CATEGORY_LABELS: Record<MaterialCategory, string> = {
  paint: 'Paint', tile: 'Tiles', stone: 'Stone / quartz', timber: 'Timber', vinyl: 'Vinyl (SPC/LVT)', laminate: 'Laminate',
  wallpaper: 'Wallpaper', fabric: 'Fabric', metal: 'Metal', glass: 'Glass', concrete: 'Cement / concrete', plastic: 'Ceramic / other', other: 'Other',
};

export function SidePanel() {
  const ui = useUI();
  const tabs = [
    ['materials', 'Materials'], ['schemes', 'Schemes'], ['lighting', 'Lighting'], ['views', 'Views'], ['checks', 'Checks'],
  ] as const;
  if (ui.leftPanel === 'none') {
    return (
      <div className="sidepanel collapsed">
        <button onClick={() => ui.set({ leftPanel: 'materials' })} title="Open panel">›</button>
      </div>
    );
  }
  return (
    <div className="sidepanel">
      <div className="tabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={ui.leftPanel === id ? 'active' : ''} onClick={() => ui.set({ leftPanel: id })}>{label}</button>
        ))}
        <button onClick={() => ui.set({ leftPanel: 'none' })} title="Collapse">‹</button>
      </div>
      <div className="panel-body">
        {ui.leftPanel === 'materials' && <MaterialsTab />}
        {ui.leftPanel === 'schemes' && <SchemesTab />}
        {ui.leftPanel === 'lighting' && <LightingTab />}
        {ui.leftPanel === 'views' && <ViewsTab />}
        {ui.leftPanel === 'checks' && <ChecksTab />}
      </div>
    </div>
  );
}

function MaterialsTab() {
  const project = useProject((s) => s.project);
  const sel = useUI((s) => s.selection);
  const [filter, setFilter] = useState('');
  const [studio, setStudio] = useState<Material | 'new' | null>(null);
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

  return (
    <div>
      <div className="hint">
        {targetKey ? (
          <>Click a material to apply it to <b>{describeKey(targetKey, project)}</b>.</>
        ) : (
          <>Select a wall face, floor or ceiling in the 3D view (or a room in the plan) to apply a material.</>
        )}
      </div>
      <div className="row">
        <input placeholder="Search materials" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button onClick={() => setStudio('new')} title="Create a material from a photo">+ From photo</button>
      </div>
      {groups.map((g) => g.items.length ? (
        <div key={g.label} className="mat-group">
          <div className="mat-group-title">{g.label}</div>
          <div className="mat-grid">
            {g.items.map((m) => (
              <div
                key={m.id}
                className={`mat-item ${current === m.id ? 'active' : ''}`}
                onClick={() => targetKey && assignMaterial(targetKey, m.id)}
                onDoubleClick={() => setStudio(m)}
                title={`${m.name}${m.sizeW && m.pattern !== 'none' ? ` · ${m.sizeW}×${m.sizeH} mm` : ''}\nDouble-click to edit`}
              >
                <MaterialSwatch m={m} size={56} />
                <div className="mat-name">{m.name}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null)}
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
          <input type="number" value={env.daylight.northAngle} step={15} onChange={(e) => update('North', (d) => void (d.environment.daylight.northAngle = Number(e.target.value)), 'north')} />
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
