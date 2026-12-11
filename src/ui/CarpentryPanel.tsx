// The Carpentry panel (left rail): every built-in the app can place, as tiles like Materials &
// finishes (drawing, name, size), grouped and searchable, plus "My carpentry": the user's own
// items with their own name, size, options and finishes. Click a tile, then click in the plan.
import { useMemo, useState } from 'react';
import { Pencil, Copy, Trash2, MousePointerClick } from 'lucide-react';
import { useProject } from '../model/store';
import type { BuiltInKind, BuiltInTemplate } from '../model/types';
import { BUILTIN_GROUPS, CATALOGUE, catalogueEntry, type ParamDef } from '../model/builtins';
import { addBuiltinTemplate, deleteBuiltinTemplate, updateBuiltinTemplate, type TemplateSpec } from '../model/commands';
import { useUI } from './uiStore';
import { BuiltinThumb } from './BuiltinThumb';
import { FurnitureThumb } from './FurnitureThumb';
import { isLoose, variantById, VARIANTS } from '../model/furniture';
import { ContextMenu } from './MaterialTile';
import { Dialog } from './Dialog';
import { NumberField } from './NumberField';
import { toastUndo } from './Toast';

const MY = 'My carpentry';

/** The tile picture: a drawn elevation for carpentry, a small render of the real shape for furniture. */
function Thumb({ spec, size: px }: { spec: Pick<BuiltInTemplate, 'kind' | 'width' | 'depth' | 'height' | 'params' | 'materials'>; size?: number }) {
  return isLoose(spec.kind) ? <FurnitureThumb spec={spec} size={px} /> : <BuiltinThumb spec={spec} size={px} />;
}
const size = (w: number, d: number, h: number) => `${w}×${d}×${h}`;

/** Arm the Built-in tool with a catalogue kind or a template; makes sure the plan is showing. */
function arm(kind: BuiltInKind, template: string | null) {
  const ui = useUI.getState();
  ui.set({ builtinKind: kind, builtinTemplate: template, tool: 'builtin', ...(ui.layout === '3d' ? { layout: 'split' as const } : {}) });
}

export function CarpentryTab() {
  const project = useProject((s) => s.project);
  const ui = useUI();
  const [filter, setFilter] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<{ id: string | null; spec: TemplateSpec } | null>(null);
  const q = filter.trim().toLowerCase();
  const templates = Object.values(project.builtinTemplates ?? {});
  const armed = ui.tool === 'builtin';
  const armedLabel = !armed ? null : ui.builtinTemplate
    ? project.builtinTemplates?.[ui.builtinTemplate]?.name ?? variantById(ui.builtinTemplate)?.name
    : catalogueEntry(ui.builtinKind as BuiltInKind)?.label;

  const groups = useMemo(() => {
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    const mine = templates.filter((t) => match(t.name) || match(catalogueEntry(t.kind).label));
    const cat = BUILTIN_GROUPS.map((g) => ({
      label: g as string,
      items: CATALOGUE.filter((c) => !c.loose && c.group === g && (match(c.label) || match(g))),
      // Furniture groups show ready-made pieces (a kind in several shapes and finishes).
      variants: VARIANTS.filter((v) => {
        const c = catalogueEntry(v.kind);
        return c.group === g && (match(v.name) || match(c.label) || match(g));
      }),
    }));
    return { mine, cat };
  }, [templates, q]);

  const toggle = (label: string) => {
    if (q) return;
    setCollapsed((c) => { const n = new Set(c); if (n.has(label)) n.delete(label); else n.add(label); return n; });
  };
  const newCustom = (kind: BuiltInKind = 'custom') => {
    const c = catalogueEntry(kind);
    setEditing({ id: null, spec: { kind, name: kind === 'custom' ? 'My cabinet' : c.label, width: c.width, depth: c.depth, height: c.height, elevation: c.elevation, params: {}, materials: {} } });
  };

  return (
    <div className="materials-panel carpentry-panel">
      <div className="panel-sticky">
        <div className={`target-chip${armed ? ' on' : ''}`}>
          {armed && armedLabel ? (
            <>
              <span className="target-label">Placing</span>
              <b>{armedLabel}</b>
              <button className="icon-btn" onClick={() => ui.setTool('select')} title="Stop placing (Esc)">✕</button>
            </>
          ) : (
            <span><MousePointerClick size={13} style={{ verticalAlign: '-2px' }} /> Click an item, then click in the plan to place it. Carpentry backs onto a nearby wall; furniture stays where you put it.</span>
          )}
        </div>
        <div className="search-row">
          <input type="search" placeholder="Search carpentry and furniture…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button className="primary" onClick={() => newCustom()} title="Make your own item with your own size, fronts and finishes">+ Custom</button>
        </div>
      </div>

      <details className="mat-group" open={!!q || !collapsed.has(MY)}>
        <summary onClick={(e) => { e.preventDefault(); toggle(MY); }}>
          <span>{MY}</span><span className="count">{groups.mine.length}</span>
        </summary>
        {groups.mine.length ? (
          <div className="mat-grid">
            {groups.mine.map((t) => (
              <TemplateTile
                key={t.id} t={t} active={armed && ui.builtinTemplate === t.id}
                onEdit={() => setEditing({ id: t.id, spec: stripId(t) })}
                onDuplicate={() => addBuiltinTemplate({ ...stripId(t), name: `${t.name} copy` })}
              />
            ))}
          </div>
        ) : !q && (
          <div className="hint empty-group">
            Your own items appear here. Use <b>+ Custom</b> to make one (a cabinet, drawers, an aircon, a fridge…) with your own
            dimensions, or select a placed item and choose <b>Save to My carpentry</b>.
          </div>
        )}
      </details>

      {groups.cat.map((g) => g.items.length + g.variants.length ? (
        <details key={g.label} className="mat-group" open={!!q || !collapsed.has(g.label)}>
          <summary onClick={(e) => { e.preventDefault(); toggle(g.label); }}>
            <span>{g.label}</span><span className="count">{g.items.length + g.variants.length}</span>
          </summary>
          <div className="mat-grid">
            {g.items.map((c) => (
              <div
                key={c.kind} role="button" tabIndex={0}
                className={`mat-item bi-item${armed && !ui.builtinTemplate && ui.builtinKind === c.kind ? ' active' : ''}`}
                onClick={() => arm(c.kind, null)}
                onDoubleClick={() => newCustom(c.kind)}
                onKeyDown={(e) => { if (e.key === 'Enter') arm(c.kind, null); }}
                title={`${c.label}\n${size(c.width, c.depth, c.height)} mm (W×D×H)\n${c.note}\n\nClick, then click in the plan to place · Double-click to make your own version`}
              >
                <span className="mat-thumb"><BuiltinThumb spec={{ kind: c.kind, width: c.width, height: c.height }} /></span>
                <span className="mat-name">{c.label}</span>
                <span className="bi-size">{size(c.width, c.depth, c.height)}</span>
              </div>
            ))}
            {g.variants.map((v) => (
              <div
                key={v.id} role="button" tabIndex={0}
                className={`mat-item bi-item furn-item${armed && ui.builtinTemplate === v.id ? ' active' : ''}`}
                onClick={() => arm(v.kind, v.id)}
                onDoubleClick={() => setEditing({ id: null, spec: stripId(v) })}
                onKeyDown={(e) => { if (e.key === 'Enter') arm(v.kind, v.id); }}
                title={`${v.name}\n${size(v.width, v.depth, v.height)} mm (W×D×H)\n${catalogueEntry(v.kind).note}\n\nClick, then click in the plan to place · Double-click to make your own version`}
              >
                <span className="mat-thumb"><FurnitureThumb spec={v} /></span>
                <span className="mat-name">{v.name}</span>
                <span className="bi-size">{size(v.width, v.depth, v.height)}</span>
              </div>
            ))}
          </div>
        </details>
      ) : null)}
      {q && !groups.mine.length && groups.cat.every((g) => !g.items.length && !g.variants.length) && <div className="hint">Nothing matches “{filter}”. Use <b>+ Custom</b> to make it.</div>}
      {editing && (
        <CarpentryDialog
          initial={editing.spec} isNew={!editing.id}
          onClose={() => setEditing(null)}
          onSave={(spec, place) => {
            let id = editing.id;
            if (id) updateBuiltinTemplate(id, spec);
            else id = addBuiltinTemplate(spec);
            setEditing(null);
            if (place) arm(spec.kind, id);
          }}
        />
      )}
    </div>
  );
}

const stripId = ({ id: _id, ...rest }: BuiltInTemplate): TemplateSpec => rest;

function TemplateTile({ t, active, onEdit, onDuplicate }: { t: BuiltInTemplate; active: boolean; onEdit: () => void; onDuplicate: () => void }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const remove = () => { deleteBuiltinTemplate(t.id); toastUndo(`Removed “${t.name}” from My carpentry`); };
  return (
    <>
      <div
        role="button" tabIndex={0}
        className={`mat-item bi-item${active ? ' active' : ''}`}
        onClick={() => arm(t.kind, t.id)}
        onDoubleClick={onEdit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') arm(t.kind, t.id);
          if (e.key === 'Delete') { e.stopPropagation(); remove(); }
        }}
        onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}
        title={`${t.name}\n${size(t.width, t.depth, t.height)} mm (W×D×H), bottom ${t.elevation} mm above the floor\n\nClick, then click in the plan to place · Double-click to edit · Right-click for more`}
      >
        <span className="mat-thumb"><Thumb spec={t} /></span>
        <span className="mat-name">{t.name}</span>
        <span className="bi-size">{size(t.width, t.depth, t.height)}</span>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x} y={menu.y} onClose={() => setMenu(null)}
          items={[
            { label: 'Edit…', icon: <Pencil size={14} />, onClick: onEdit },
            { label: 'Duplicate', icon: <Copy size={14} />, onClick: onDuplicate },
            { sep: true },
            { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: remove },
          ]}
        />
      )}
    </>
  );
}

// ---- The custom carpentry dialog ----------------------------------------------------------------

/** Types a custom item can be based on: a plain custom cabinet first, then every catalogue item. */
const BASES = CATALOGUE.filter((c) => c.kind === 'custom').concat(CATALOGUE.filter((c) => c.kind !== 'custom'));

function CarpentryDialog({ initial, isNew, onClose, onSave }: {
  initial: TemplateSpec; isNew: boolean; onClose: () => void; onSave: (spec: TemplateSpec, place: boolean) => void;
}) {
  const [spec, setSpec] = useState<TemplateSpec>(initial);
  const entry = catalogueEntry(spec.kind);
  const set = (p: Partial<TemplateSpec>) => setSpec((s) => ({ ...s, ...p }));
  const val = (d: ParamDef) => (d.key in spec.params ? spec.params[d.key] : d.default);
  const setParam = (k: string, v: number | string | boolean) => setSpec((s) => ({ ...s, params: { ...s.params, [k]: v } }));
  const changeKind = (kind: BuiltInKind) => {
    const c = catalogueEntry(kind);
    const wasDefaultName = !spec.name.trim() || spec.name === entry.label || spec.name === 'My cabinet';
    setSpec({
      kind, name: wasDefaultName ? (kind === 'custom' ? 'My cabinet' : c.label) : spec.name,
      width: c.width, depth: c.depth, height: c.height, elevation: c.elevation, params: {}, materials: {},
    });
  };
  const ok = spec.name.trim().length > 0 && spec.width > 0 && spec.depth > 0 && spec.height > 0;
  const save = (place: boolean) => ok && onSave({ ...spec, name: spec.name.trim() }, place);
  const dim = (label: string, key: 'width' | 'depth' | 'height' | 'elevation', min: number, hint?: string) => (
    <label className="num" title={hint}>
      <span>{label}</span>
      <NumberField value={spec[key]} step={10} min={min} onCommit={(v) => set({ [key]: Math.max(min, v) } as Partial<TemplateSpec>)} />
      <span className="unit">mm</span>
    </label>
  );
  return (
    <Dialog
      title={isNew ? 'New carpentry item' : `Edit “${initial.name}”`}
      size="md" className="carpentry-dlg" onClose={onClose}
      actions={
        <>
          <button onClick={onClose}>Cancel</button>
          {isNew && <button disabled={!ok} onClick={() => save(false)}>Save</button>}
          <button className="primary" disabled={!ok} onClick={() => save(isNew)}>{isNew ? 'Save and place' : 'Save'}</button>
        </>
      }
    >
      <div className="carp-grid">
        <div className="carp-preview">
          <Thumb spec={spec} size={180} />
          <div className="bi-size">{size(spec.width, spec.depth, spec.height)} mm</div>
          <div className="hint">Bottom {spec.elevation} mm above the floor · top at {spec.elevation + spec.height} mm</div>
        </div>
        <div className="carp-form">
          <label>Name <input value={spec.name} autoFocus onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Study drawers, Bomb shelter door cabinet" /></label>
          <label>Type
            <select value={spec.kind} onChange={(e) => changeKind(e.target.value as BuiltInKind)}>
              {BASES.map((c) => <option key={c.kind} value={c.kind}>{c.kind === 'custom' ? 'Custom cabinet (any box, your fronts)' : `${c.label} (${c.group})`}</option>)}
            </select>
          </label>
          <div className="section-title">Size</div>
          {dim('Width', 'width', 20)}
          {dim('Depth', 'depth', 5)}
          {dim('Height', 'height', 2)}
          {dim('Bottom above floor', 'elevation', 0, 'Height of the underside above the finished floor (AFFL): 0 for floor-standing; e.g. 1500 for wall cabinets, 2050 for an aircon')}
          {entry.params.length > 0 && <div className="section-title">Options</div>}
          {entry.params.map((d) => {
            const v = val(d);
            if (d.type === 'bool') return <label key={d.key} className="check"><input type="checkbox" checked={!!v} onChange={(e) => setParam(d.key, e.target.checked)} /> {d.label}</label>;
            if (d.type === 'select') {
              return (
                <label key={d.key}>{d.label}
                  <select value={String(v)} onChange={(e) => setParam(d.key, e.target.value)}>
                    {d.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
              );
            }
            return (
              <label key={d.key} className="num">
                <span>{d.label}</span>
                <NumberField value={Number(v)} step={d.step ?? 10} min={d.min} max={d.max} onCommit={(x) => setParam(d.key, Math.max(d.min ?? -Infinity, Math.min(d.max ?? Infinity, x)))} />
                <span className="unit">{d.unit ?? 'mm'}</span>
              </label>
            );
          })}
          <div className="hint">{entry.note}</div>
          <div className="hint">Choose finishes after placing: select the item and pick them in the properties pane.</div>
        </div>
      </div>
    </Dialog>
  );
}
