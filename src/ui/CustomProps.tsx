import { NumberField } from './NumberField';
// Inspector panels for renovation customisations: false ceilings + cove lighting, skirting,
// wall features, curtains & blinds, and window glazing / frames.
import { useMemo } from 'react';
import { surfaceMaterialId, useProject } from '../model/store';
import type { Ceiling, MaterialCategory, Opening, WallFeature, WindowTreatment } from '../model/types';
import { GLASS_TYPES, type GlassType } from '../model/presets';
import { addFeature, addTreatment, assignMaterial, FEATURE_KINDS, setCeilingDesign, TREATMENT_KINDS } from '../model/commands';
import { findFaces, roomOutline, solvePlan } from '../geometry/plan';
import { cctToHex } from '../render/color';
import { useUI } from './uiStore';
import { MaterialSwatch } from './MaterialSwatch';

export function Num({ label, value, onChange, step = 10, min, max, unit = 'mm' }: {
  label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string;
}) {
  return (
    <label className="num">
      <span>{label}</span>
      <NumberField value={value} step={step} min={min} max={max} onCommit={onChange} />
      <span className="unit">{unit}</span>
    </label>
  );
}

/**
 * Material for one surface key, as set in the project.
 * The dropdown lists the library filtered to sensible categories. "Library…" opens the full
 * materials panel (with photo import) targeting the same surface.
 */
export function MaterialPicker({ label, surfaceKey, fallbackId, categories }: {
  label: string; surfaceKey: string; fallbackId: string; categories?: MaterialCategory[];
}) {
  const project = useProject((s) => s.project);
  const ui = useUI();
  const current = surfaceMaterialId(project, surfaceKey) ?? fallbackId;
  const m = project.materials[current];
  const options = Object.values(project.materials)
    .filter((x) => !categories || categories.includes(x.category) || x.id === current)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="material-picker">
      <span className="mp-label">{label}</span>
      <div className="row">
        {m ? <MaterialSwatch m={m} size={28} /> : <div className="swatch empty" />}
        <select value={current} onChange={(e) => assignMaterial(surfaceKey, e.target.value)}>
          {options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button
          title="Pick from the full library or import from a photo"
          onClick={() => { ui.select({ type: 'surface', id: surfaceKey.split(':')[1], key: surfaceKey }); ui.set({ leftPanel: 'materials' }); }}
        >…</button>
      </div>
    </div>
  );
}

// ---- Ceiling design + skirting (shown in the Room inspector) ----------------------------------

export function CeilingDesign({ roomId }: { roomId: string }) {
  const project = useProject((s) => s.project);
  const update = useProject((s) => s.update);
  const room = project.rooms[roomId];
  const c = Object.values(project.ceilings).find((x) => x.roomId === roomId);
  const outline = useMemo(() => roomOutline(findFaces(project, room.levelId), room.seed), [project, room]);
  const roomWalls = useMemo(() => {
    if (!outline) return [];
    const seen = new Set<string>();
    return outline.edgeWalls
      .map((id, i) => ({ id, len: Math.hypot(outline.inner[(i + 1) % outline.inner.length].x - outline.inner[i].x, outline.inner[(i + 1) % outline.inner.length].y - outline.inner[i].y) }))
      .filter((w) => !seen.has(w.id) && seen.add(w.id));
  }, [outline]);
  const windowWalls = roomWalls.filter((w) => Object.values(project.openings).some((o) => o.wallId === w.id && o.kind === 'window')).map((w) => w.id);
  const set = (p: Partial<Ceiling>) => c && update('Edit ceiling', (d) => void Object.assign(d.ceilings[c.id], p), `ceil-${c.id}-${Object.keys(p).join()}`);
  return (
    <div className="section-block">
      <div className="section-title">Ceiling design</div>
      <select
        value={c?.kind ?? 'none'}
        onChange={(e) => setCeilingDesign(roomId, e.target.value === 'none' ? null : (e.target.value as Ceiling['kind']), windowWalls.length ? windowWalls : roomWalls.slice(0, 1).map((w) => w.id))}
      >
        <option value="none">Plain slab (no false ceiling)</option>
        <option value="flat">Flat false ceiling</option>
        <option value="perimeter">Perimeter band (with or without cove)</option>
        <option value="lbox">L-box / bulkhead along walls</option>
        <option value="island">Floating island</option>
      </select>
      {c && (
        <>
          <Num label="Underside height" value={c.height} onChange={(v) => set({ height: Math.max(1800, Math.min(room.ceilingHeight - 50, v)) })} />
          <div className="hint">Slab at {room.ceilingHeight} mm → {room.ceilingHeight - c.height} mm drop.{room.ceilingHeight - c.height < 150 && ' Most false ceilings need 150 mm+ for framing and downlights.'}</div>
          {c.kind !== 'flat' && <Num label={c.kind === 'island' ? 'Inset from walls' : 'Band width'} value={c.band} onChange={(v) => set({ band: Math.max(100, v) })} />}
          {c.kind === 'lbox' && (
            <div className="check-list">
              <div className="hint">Runs along:</div>
              {roomWalls.map((w, i) => (
                <label key={w.id} className="check-row">
                  <input type="checkbox" checked={c.walls.includes(w.id)} onChange={(e) => set({ walls: e.target.checked ? [...c.walls, w.id] : c.walls.filter((x) => x !== w.id) })} />
                  Wall {i + 1} · {(w.len / 1000).toFixed(2)} m{windowWalls.includes(w.id) ? ' (window)' : ''}
                </label>
              ))}
            </div>
          )}
          {c.kind !== 'flat' && (
            <label className="check"><input type="checkbox" checked={c.cove} onChange={(e) => set({ cove: e.target.checked })} /> Cove with hidden LED strip</label>
          )}
          {c.cove && c.kind !== 'flat' && (
            <>
              <Num label="Cove lip" value={c.coveLip} onChange={(v) => set({ coveLip: Math.max(50, v) })} />
              <label className="check"><input type="checkbox" checked={c.coveOn} onChange={(e) => set({ coveOn: e.target.checked })} /> Cove light on</label>
              <Num label="LED output" value={c.coveLumensPerM} onChange={(v) => set({ coveLumensPerM: Math.max(0, v) })} step={50} unit="lm/m" />
              <label>Cove colour {c.coveCct} K <span className="cct-swatch" style={{ background: cctToHex(c.coveCct) }} />
                <input type="range" min={2200} max={6500} step={100} value={c.coveCct} onChange={(e) => set({ coveCct: Number(e.target.value) })} />
              </label>
              <div className="hint">Typical LED tape: 4.8 W/m ≈ 400 lm/m (subtle), 9.6 W/m ≈ 800 lm/m, 14 W/m ≈ 1,200 lm/m.</div>
            </>
          )}
          <MaterialPicker label="False ceiling finish" surfaceKey={`ceiling:${c.id}`} fallbackId={c.materialId} categories={['paint', 'timber', 'wallpaper', 'concrete', 'metal']} />
        </>
      )}
    </div>
  );
}

export function SkirtingEditor({ roomId }: { roomId: string }) {
  const update = useProject((s) => s.update);
  const room = useProject((s) => s.project.rooms[roomId]);
  const sk = room.skirting;
  const set = (p: Partial<typeof sk>) => update('Edit skirting', (d) => void Object.assign(d.rooms[roomId].skirting, p), `sk-${roomId}-${Object.keys(p).join()}`);
  return (
    <div className="section-block">
      <div className="section-title">Skirting</div>
      <div className="row chips">
        {[0, 60, 80, 100, 150].map((h) => <button key={h} className={sk.height === h ? 'active' : ''} onClick={() => set({ height: h })}>{h === 0 ? 'None' : `${h}`}</button>)}
      </div>
      {sk.height > 0 && (
        <>
          <Num label="Height" value={sk.height} onChange={(v) => set({ height: Math.max(0, v) })} />
          <Num label="Thickness" value={sk.depth} onChange={(v) => set({ depth: Math.max(5, v) })} />
          <label>Profile</label>
          <div className="row chips">
            {([['flat', 'Square'], ['bevel', 'Bevelled'], ['round', 'Rounded'], ['classic', 'Classic']] as const).map(([p, name]) => (
              <button key={p} className={(sk.profile ?? 'flat') === p ? 'active' : ''} onClick={() => set({ profile: p })}>{name}</button>
            ))}
          </div>
          <MaterialPicker label="Skirting finish" surfaceKey={`room:${roomId}:skirting`} fallbackId={sk.materialId} categories={['plastic', 'timber', 'metal', 'tile', 'stone', 'paint']} />
        </>
      )}
    </div>
  );
}

// ---- Wall features --------------------------------------------------------------------------

/** Features on one face of a wall, with "add" buttons (shown for walls and wall surfaces). */
export function FaceFeatures({ wallId, side }: { wallId: string; side: 'L' | 'R' }) {
  const project = useProject((s) => s.project);
  const ui = useUI();
  const wall = project.walls[wallId];
  const ws = useMemo(() => (wall ? solvePlan(project, wall.levelId).walls.get(wallId) : undefined), [project, wall, wallId]);
  if (!wall || !ws) return null;
  const list = Object.values(project.features).filter((f) => f.wallId === wallId && f.side === side);
  const range = side === 'L' ? ws.leftRange : ws.rightRange;
  return (
    <div className="section-block">
      <div className="section-title">Features on face {side === 'L' ? 'A' : 'B'}</div>
      {list.map((f) => (
        <button key={f.id} className="list-item" onClick={() => ui.select({ type: 'feature', id: f.id })}>
          {f.label || FEATURE_KINDS.find((k) => k.kind === f.kind)?.label} · {Math.round(f.end - f.start)} × {Math.round(f.top - f.bottom)} mm
        </button>
      ))}
      <select value="" onChange={(e) => {
        if (!e.target.value) return;
        const id = addFeature(wallId, side, e.target.value as WallFeature['kind'], [range[0], range[1]]);
        ui.select({ type: 'feature', id });
      }}>
        <option value="">+ Add feature to this face…</option>
        {FEATURE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
      </select>
    </div>
  );
}

export function FeatureProps({ id }: { id: string }) {
  const update = useProject((s) => s.update);
  const project = useProject((s) => s.project);
  const f = project.features[id];
  const wall = project.walls[f.wallId];
  const ws = useMemo(() => (wall ? solvePlan(project, wall.levelId).walls.get(f.wallId) : undefined), [project, wall, f.wallId]);
  const set = (p: Partial<WallFeature>) => update('Edit wall feature', (d) => void Object.assign(d.features[id], p), `feat-${id}-${Object.keys(p).join()}`);
  const range = ws ? (f.side === 'L' ? ws.leftRange : ws.rightRange) : [0, 0];
  const woodish: MaterialCategory[] = ['timber', 'laminate', 'plastic', 'paint', 'metal'];
  const finishCats: MaterialCategory[] = ['paint', 'wallpaper', 'tile', 'stone', 'concrete', 'timber', 'laminate', 'fabric', 'metal', 'glass', 'plastic', 'other'];
  return (
    <div>
      <div className="insp-title">Wall feature</div>
      <label>Name <input value={f.label} placeholder="e.g. TV feature wall" onChange={(e) => set({ label: e.target.value })} /></label>
      <label>Type
        <select value={f.kind} onChange={(e) => set({ kind: e.target.value as WallFeature['kind'] })}>
          {FEATURE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </select>
      </label>
      <label>Face
        <select value={f.side} onChange={(e) => set({ side: e.target.value as 'L' | 'R' })}><option value="L">A</option><option value="R">B</option></select>
      </label>
      <MaterialPicker label={f.kind === 'finish' ? 'Finish' : 'Material'} surfaceKey={`feature:${id}`} fallbackId={f.materialId} categories={f.kind === 'finish' ? finishCats : woodish} />
      {f.kind === 'slats' && <MaterialPicker label="Backing" surfaceKey={`feature:${id}:back`} fallbackId={f.backMaterialId ?? 'felt-black'} categories={['fabric', 'paint', 'laminate', 'timber']} />}
      <div className="section-title">Size & position</div>
      <div className="row">
        <button onClick={() => set({ start: range[0], end: range[1] })}>Full width</button>
        <button onClick={() => set({ bottom: 0, top: wall?.height ?? f.top })}>Full height</button>
      </div>
      <Num label="From face start" value={f.start - range[0]} onChange={(v) => set({ start: range[0] + Math.max(0, v) })} />
      <Num label="Width" value={f.end - f.start} onChange={(v) => set({ end: f.start + Math.max(20, v) })} />
      <Num label="Bottom (AFFL)" value={f.bottom} onChange={(v) => set({ bottom: Math.max(0, v) })} />
      <Num label={f.kind === 'shelf' ? 'Thickness' : 'Height'} value={f.kind === 'shelf' ? f.module : f.top - f.bottom} onChange={(v) => (f.kind === 'shelf' ? set({ module: Math.max(12, v) }) : set({ top: f.bottom + Math.max(20, v) }))} />
      <Num label={f.kind === 'shelf' ? 'Shelf depth' : 'Projection'} value={f.depth} onChange={(v) => set({ depth: Math.max(0, v) })} />
      {f.kind === 'slats' && (
        <>
          <Num label="Slat width" value={f.module} onChange={(v) => set({ module: Math.max(10, v) })} />
          <Num label="Gap" value={f.gap} onChange={(v) => set({ gap: Math.max(0, v) })} />
        </>
      )}
      {f.kind === 'fluted' && <Num label="Flute width" value={f.module} onChange={(v) => set({ module: Math.max(10, v) })} />}
      {f.kind === 'panelled' && (
        <>
          <Num label="Panels across" value={f.panelsX} step={1} unit="" onChange={(v) => set({ panelsX: Math.max(1, Math.round(v)) })} />
          <Num label="Panels down" value={f.panelsY} step={1} unit="" onChange={(v) => set({ panelsY: Math.max(1, Math.round(v)) })} />
        </>
      )}
      <div className="section-title">Backlight (LED along the top)</div>
      <Num label="LED output" value={f.ledLumensPerM} step={50} unit="lm/m (0 = none)" onChange={(v) => set({ ledLumensPerM: Math.max(0, v) })} />
      {f.ledLumensPerM > 0 && (
        <label>LED colour {f.ledCct} K <span className="cct-swatch" style={{ background: cctToHex(f.ledCct) }} />
          <input type="range" min={2200} max={6500} step={100} value={f.ledCct} onChange={(e) => set({ ledCct: Number(e.target.value) })} />
        </label>
      )}
    </div>
  );
}

// ---- Windows: glazing + curtains & blinds ----------------------------------------------------

export function GlazingEditor({ o }: { o: Opening }) {
  const update = useProject((s) => s.update);
  const set = (p: Partial<Opening>) => update('Edit glazing', (d) => void Object.assign(d.openings[o.id], p), `glz-${o.id}-${Object.keys(p).join()}`);
  return (
    <div className="section-block">
      <div className="section-title">Glass & frame</div>
      <label>Glass
        <select value={o.glass} onChange={(e) => {
          const g = e.target.value as GlassType;
          set({ glass: g, glassTransmittance: GLASS_TYPES[g].transmittance });
        }}>
          {Object.entries(GLASS_TYPES).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}
        </select>
      </label>
      <label>Light transmission {Math.round(o.glassTransmittance * 100)}%
        <input type="range" min={0.1} max={0.9} step={0.01} value={o.glassTransmittance} onChange={(e) => set({ glassTransmittance: Number(e.target.value) })} />
      </label>
      <MaterialPicker label="Frame finish" surfaceKey={`opening:${o.id}:frame`} fallbackId={o.frameMaterialId ?? 'metal-black'} categories={['metal', 'timber', 'plastic']} />
      <Num label="Frame width" value={o.frameWidth} onChange={(v) => set({ frameWidth: Math.max(20, Math.min(150, v)) })} />
      <Num label="Panels across" value={o.panesX} step={1} unit="(0 = auto)" onChange={(v) => set({ panesX: Math.max(0, Math.min(12, Math.round(v))) })} />
      <Num label="Panels down" value={o.panesY} step={1} unit="(0 = auto)" onChange={(v) => set({ panesY: Math.max(0, Math.min(8, Math.round(v))) })} />
    </div>
  );
}

export function OpeningTreatments({ openingId }: { openingId: string }) {
  const project = useProject((s) => s.project);
  const ui = useUI();
  const list = Object.values(project.treatments).filter((t) => t.openingId === openingId);
  return (
    <div className="section-block">
      <div className="section-title">Curtains & blinds</div>
      {list.map((t) => (
        <button key={t.id} className="list-item" onClick={() => ui.select({ type: 'treatment', id: t.id })}>
          {TREATMENT_KINDS.find((k) => k.kind === t.kind)?.label} · {project.materials[t.materialId]?.name ?? t.materialId}
        </button>
      ))}
      <select value="" onChange={(e) => {
        if (!e.target.value) return;
        const id = addTreatment(openingId, e.target.value as WindowTreatment['kind']);
        ui.select({ type: 'treatment', id });
      }}>
        <option value="">+ Add curtain / blind…</option>
        {TREATMENT_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
      </select>
    </div>
  );
}

export function TreatmentProps({ id }: { id: string }) {
  const update = useProject((s) => s.update);
  const t = useProject((s) => s.project.treatments[id]);
  const ui = useUI();
  const set = (p: Partial<WindowTreatment>) => update('Edit curtain / blind', (d) => void Object.assign(d.treatments[id], p), `tr-${id}-${Object.keys(p).join()}`);
  const isCurtain = t.kind === 'curtain' || t.kind === 'sheer' || t.kind === 'day-night';
  const slatted = t.kind === 'venetian' || t.kind === 'vertical';
  return (
    <div>
      <div className="insp-title">Curtain / blind</div>
      <label>Type
        <select value={t.kind} onChange={(e) => {
          const kind = e.target.value as WindowTreatment['kind'];
          const preset = TREATMENT_KINDS.find((k) => k.kind === kind)!;
          set({ kind, ...preset.defaults });
        }}>
          {TREATMENT_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </select>
      </label>
      <MaterialPicker label={t.kind === 'day-night' ? 'Curtain (night)' : 'Fabric / slat'} surfaceKey={`treatment:${id}`} fallbackId={t.materialId} categories={slatted ? ['metal', 'timber', 'fabric', 'plastic'] : ['fabric']} />
      {(t.kind === 'day-night' || t.kind === 'zebra') && (
        <MaterialPicker label={t.kind === 'zebra' ? 'Sheer bands' : 'Sheer (day)'} surfaceKey={`treatment:${id}:sheer`} fallbackId={t.sheerMaterialId} categories={['fabric']} />
      )}
      <label>{isCurtain || t.kind === 'vertical' ? 'Drawn open' : 'Raised'} {Math.round(t.open * 100)}%
        <input type="range" min={0} max={1} step={0.05} value={t.open} onChange={(e) => set({ open: Number(e.target.value) })} />
      </label>
      {slatted && (
        <label>Slat angle {t.tilt}°
          <input type="range" min={0} max={85} step={5} value={t.tilt} onChange={(e) => set({ tilt: Number(e.target.value) })} />
        </label>
      )}
      <label>Mounting
        <select value={t.mount} onChange={(e) => set({ mount: e.target.value as WindowTreatment['mount'] })}>
          <option value="ceiling">Ceiling track (floor to ceiling)</option>
          <option value="wall">Wall, above the window</option>
          {!isCurtain && <option value="recess">Inside the window recess</option>}
        </select>
      </label>
      {isCurtain && (
        <label>Length
          <select value={t.drop} onChange={(e) => set({ drop: e.target.value as WindowTreatment['drop'] })}>
            <option value="floor">To the floor</option>
            <option value="sill">To the sill</option>
          </select>
        </label>
      )}
      {t.mount !== 'recess' && <Num label="Extends past each side" value={t.overlap} onChange={(v) => set({ overlap: Math.max(0, v) })} />}
      <label>Hangs on
        <select value={t.side} onChange={(e) => set({ side: e.target.value as WindowTreatment['side'] })}>
          <option value="auto">Room side (auto)</option><option value="L">Face A</option><option value="R">Face B</option>
        </select>
      </label>
      <button onClick={() => ui.select({ type: 'opening', id: t.openingId })}>← Back to window</button>
    </div>
  );
}
