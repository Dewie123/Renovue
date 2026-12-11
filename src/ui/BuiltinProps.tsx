// Inspector panel for built-ins (all dimensions, placement, kind parameters, material slots) and
// the catalogue picker shown in the Built-in tool's options.
import { useMemo } from 'react';
import { surfaceMaterialId, useProject } from '../model/store';
import type { BuiltIn } from '../model/types';
import { BUILTIN_GROUPS, CATALOGUE, catalogueEntry, centreOf, movedTo, param, slotDefault, type ParamDef } from '../model/builtins';
import { assignMaterial, setBuiltinParam, updateBuiltin } from '../model/commands';
import { solvePlan } from '../geometry/plan';
import { useUI } from './uiStore';
import { MaterialSwatch } from './MaterialSwatch';
import { rotateBuiltin } from './PlanBuiltins';

function Num({ label, value, onChange, step = 10, min, max, unit = 'mm' }: {
  label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string;
}) {
  return (
    <label className="num">
      <span>{label}</span>
      <input
        type="number" value={Math.round(value * 100) / 100} step={step} min={min} max={max}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(min !== undefined ? Math.max(min, max !== undefined ? Math.min(max, v) : v) : v);
        }}
      />
      <span className="unit">{unit}</span>
    </label>
  );
}

/** Catalogue picker for the Built-in tool. */
export function BuiltinCatalogue() {
  const ui = useUI();
  return (
    <div>
      {BUILTIN_GROUPS.map((g) => (
        <div key={g}>
          <div className="catalogue-group">{g}</div>
          <div className="catalogue-list">
            {CATALOGUE.filter((c) => c.group === g).map((c) => (
              <button key={c.kind} className={ui.builtinKind === c.kind ? 'active' : ''} title={c.note}
                onClick={() => ui.set({ builtinKind: c.kind, tool: 'builtin' })}>
                {c.label} <span className="unit">{c.width}×{c.depth}×{c.height}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="hint">Click in the plan to place. Near a wall the item snaps back-against the wall face and turns to face the room; kitchen base runs fill the free wall length (up to 3 m). Drag to move (hold Alt for free placement, no snapping), R to rotate 90°.</div>
    </div>
  );
}

/** Kind-specific adjustments when a parameter changes (e.g. a WC type changes its depth). */
function paramSideEffects(b: BuiltIn, key: string, value: number | string | boolean): Partial<BuiltIn> | null {
  if (b.kind === 'wc' && key === 'type') return { depth: value === 'floor' ? 680 : 540 };
  if (b.kind === 'water-heater' && key === 'type') {
    return value === 'instant' ? { width: 220, depth: 90, height: 350, elevation: 1450 } : { width: 700, depth: 400, height: 400, elevation: 2150 };
  }
  if (b.kind === 'cooker-hood' && key === 'style') return value === 'slimline' ? { depth: 300, height: 160, elevation: 1550 } : { depth: 500, height: 900 };
  if (b.kind === 'tv-console' && key === 'floating') return { elevation: value ? 250 : 0, height: value ? 350 : 450 };
  if (b.kind === 'towel-rail' && key === 'style') return value === 'ladder' ? { height: 800, elevation: 600 } : { height: 40, elevation: 1200 };
  return null;
}

export function BuiltinProps({ b }: { b: BuiltIn }) {
  const tool = useUI((s) => s.tool);
  const project = useProject((s) => s.project);
  const entry = catalogueEntry(b.kind);
  const set = (p: Partial<BuiltIn>) => updateBuiltin(b.id, p);
  const setParam = (def: ParamDef, v: number | string | boolean) => {
    setBuiltinParam(b.id, def.key, v);
    const extra = paramSideEffects(b, def.key, v);
    if (extra) updateBuiltin(b.id, extra, 'Edit built-in', `bi-${b.id}-fx-${def.key}`);
  };
  const wall = b.wallId ? project.walls[b.wallId] : undefined;
  const materials = useMemo(() => Object.values(project.materials), [project.materials]);
  const snapNow = () => {
    const solved = solvePlan(project, b.levelId).walls;
    const next = movedTo(project, b, centreOf(b), Math.max(b.depth, 600), solved);
    set(next);
  };
  return (
    <div>
      {tool === 'builtin' && <details className="catalogue-details"><summary>Place another built-in…</summary><BuiltinCatalogue /></details>}
      <div className="insp-title">{entry.label}</div>
      <label>Name <input value={b.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <Num label="Width" value={b.width} min={20} onChange={(v) => set({ width: v })} />
      <Num label="Depth" value={b.depth} min={5} onChange={(v) => set({ depth: v })} />
      <Num label="Height" value={b.height} min={2} onChange={(v) => set({ height: v })} />
      <Num label="Bottom AFFL" value={b.elevation} onChange={(v) => set({ elevation: v })} />
      <div className="hint">Top at {Math.round(b.elevation + b.height).toLocaleString()} mm above the finished floor.{b.kind === 'kitchen-base' ? ' (Counter top level.)' : ''}</div>
      <Num label="Rotation" value={b.rotation} step={90} unit="°" onChange={(v) => set({ rotation: v, wallId: undefined, side: undefined })} />
      <Num label="X" value={b.position.x} onChange={(v) => set({ position: { ...b.position, x: v } })} />
      <Num label="Y" value={b.position.y} onChange={(v) => set({ position: { ...b.position, y: v } })} />
      <div className="hint">X / Y locate the back-left corner (wall side, left when facing the unit).</div>
      <div className="row">
        <button onClick={() => rotateBuiltin(b.id)} title="Rotate 90° (R)">Rotate 90°</button>
        <button onClick={snapNow} title="Put the back against the nearest wall face">Snap to wall</button>
      </div>
      <div className="hint">{wall ? `Backed against wall ${b.wallId} (${b.side === 'R' ? 'side B' : 'side A'}).` : 'Free-standing (not attached to a wall).'}</div>

      {entry.params.length > 0 && <div className="section-title">Options</div>}
      {entry.params.map((def) => {
        const v = param<number | string | boolean>(b, def.key);
        if (def.type === 'bool') {
          return <label key={def.key} className="check"><input type="checkbox" checked={!!v} onChange={(e) => setParam(def, e.target.checked)} /> {def.label}</label>;
        }
        if (def.type === 'select') {
          return (
            <label key={def.key}>{def.label}
              <select value={String(v)} onChange={(e) => setParam(def, e.target.value)}>
                {def.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
          );
        }
        return <Num key={def.key} label={def.label} value={Number(v)} step={def.step ?? 10} min={def.min} max={def.max} unit={def.unit ?? 'mm'} onChange={(x) => setParam(def, x)} />;
      })}

      <div className="section-title">Finishes</div>
      {entry.slots.map((s) => {
        const key = `builtin:${b.id}:${s.slot}`;
        const id = surfaceMaterialId(project, key) ?? b.materials[s.slot] ?? slotDefault(b, s.slot);
        const m = project.materials[id];
        const options = materials.filter((x) => s.categories.includes(x.category) || x.id === id);
        return (
          <label key={s.slot}>{s.label}
            <div className="slot-row">
              {m ? <MaterialSwatch m={m} size={22} /> : <div className="swatch empty" />}
              <select value={id} onChange={(e) => assignMaterial(key, e.target.value)}>
                {!m && <option value={id}>{id}</option>}
                {options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
          </label>
        );
      })}
      <div className="hint">Finishes are saved in the active scheme, so each scheme can try a different look.</div>
      <div className="hint">{entry.note}</div>
    </div>
  );
}
