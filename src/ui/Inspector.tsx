import { NumberField } from './NumberField';
import { useMemo } from 'react';
import { surfaceMaterialId, useProject } from '../model/store';
import type { ElectricalKind, Light, Opening, Wall } from '../model/types';
import { DOOR_PRESETS, ELECTRICAL_PRESETS, LIGHT_PRESETS, WALL_PRESETS, WINDOW_PRESETS } from '../model/presets';
import { deleteSelection, setWallLength } from '../model/commands';
import { findFaces, roomOutline, solvePlan } from '../geometry/plan';
import { dist } from '../geometry/vec';
import { cctToHex } from '../render/color';
import { candelaFromLumens } from '../render/lighting';
import { useUI, type Tool } from './uiStore';
import { MaterialSwatch } from './MaterialSwatch';
import { describeKey } from './SidePanel';
import { CeilingDesign, FaceFeatures, FeatureProps, GlazingEditor, OpeningTreatments, SkirtingEditor, TreatmentProps } from './CustomProps';
import { BuiltinProps } from './BuiltinProps';

function Num({ label, value, onChange, step = 10, min, max, unit = 'mm' }: {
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

export function Inspector() {
  const sel = useUI((s) => s.selection);
  const ui = useUI();
  const project = useProject((s) => s.project);
  // With nothing selected the panel only holds tips, so it can fold to a strip. Selecting
  // something always shows its properties.
  if (!sel && ui.propsFolded) {
    return (
      <div className="inspector folded">
        <button className="icon-btn" onClick={() => ui.set({ propsFolded: false })} title="Show tips and tool options" aria-label="Show properties panel">‹</button>
        <span className="insp-strip-label" aria-hidden>Tips</span>
      </div>
    );
  }
  return (
    <div className="inspector">
      {!sel && <ToolOptions />}
      {sel?.type === 'wall' && project.walls[sel.id] && <WallProps wall={project.walls[sel.id]} />}
      {sel?.type === 'opening' && project.openings[sel.id] && <OpeningProps o={project.openings[sel.id]} />}
      {sel?.type === 'room' && project.rooms[sel.id] && <RoomProps id={sel.id} />}
      {sel?.type === 'light' && project.lights[sel.id] && <LightProps l={project.lights[sel.id]} />}
      {sel?.type === 'surface' && sel.key && <SurfaceProps surfaceKey={sel.key} />}
      {sel?.type === 'electrical' && project.electrical[sel.id] && <ElectricalProps id={sel.id} />}
      {sel?.type === 'feature' && project.features[sel.id] && <FeatureProps id={sel.id} />}
      {sel?.type === 'treatment' && project.treatments[sel.id] && <TreatmentProps id={sel.id} />}
      {sel?.type === 'builtin' && project.builtins?.[sel.id] && <BuiltinProps b={project.builtins[sel.id]} />}
      {sel && sel.type !== 'surface' && (
        <button className="danger" onClick={() => { deleteSelection(sel); ui.select(null); }}>Delete</button>
      )}
    </div>
  );
}

const TOOL_TITLES: Partial<Record<Tool, string>> = {
  select: 'Select', wall: 'Wall tool', room: 'Room tool', door: 'Door tool', window: 'Window tool', opening: 'Opening tool',
  builtin: 'Carpentry', light: 'Light tool', electrical: 'Electrical points', roomLabel: 'Name a room', measure: 'Measure',
};

/** Short tips for the current tool, shown while nothing is selected. */
const TOOL_TIPS: Partial<Record<Tool, string[]>> = {
  select: [
    'Click a wall, room, door or fitting in the plan or the 3D view to see and change its properties.',
    'Drag to move things; drag a wall end to reshape. Del deletes, Esc deselects.',
    'Start a new home with Wall (W) or Room (R) from the Plan tools on the left.',
  ],
  wall: ['Click to start, click for each corner; double-click or Esc to finish.'],
  room: ['Drag a rectangle: a room with its four walls. Hold Alt for no snapping.'],
  door: ['Pick a door type below, then click on a wall to place it.'],
  window: ['Pick a window type below, then click on a wall to place it.'],
  opening: ['Click on a wall to cut an opening with no door leaf (an archway or pass-through).'],
  light: ['Pick a fitting below, then click in the plan. The Lighting panel lists every fitting by room.'],
  electrical: ['Pick a point below (socket, switch, data, aircon…), then click near a wall. The list shows each point’s mounting height.'],
  roomLabel: ['Click inside a room where its name should go, then type the name (Living, Master bedroom, …).'],
  measure: ['Click two points to measure between them. Snaps to corners and walls; hold Alt for free points.'],
};

function ToolOptions() {
  const ui = useUI();
  return (
    <div>
      <div className="insp-title insp-title-row">
        <span>{TOOL_TITLES[ui.tool] ?? 'Tool options'}</span>
        <button className="icon-btn" onClick={() => ui.set({ propsFolded: true })} title="Fold this panel away (it opens again when you select something)" aria-label="Fold properties panel">›</button>
      </div>
      {TOOL_TIPS[ui.tool] && <ul className="tool-tips">{TOOL_TIPS[ui.tool]!.map((t) => <li key={t}>{t}</li>)}</ul>}
      {(ui.tool === 'wall' || ui.tool === 'room') && (
        <>
          <label>Wall type
            <select value={ui.wallType} onChange={(e) => {
              const t = e.target.value as typeof ui.wallType;
              ui.set({ wallType: t, wallThickness: WALL_PRESETS[t].thickness });
            }}>
              {(['rc', 'lightweight', 'drywall', 'brick', 'glass'] as const).map((t) => <option key={t} value={t}>{WALL_PRESETS[t].label}</option>)}
            </select>
          </label>
          <Num label="Thickness" value={ui.wallThickness} onChange={(v) => ui.set({ wallThickness: Math.max(10, v) })} />
          <div className="hint">Walls are drawn on their centre line. Type a length and press Enter for an exact size. Points snap to the grid, corners and walls; hold Alt for free placement.</div>
        </>
      )}
      {ui.tool === 'door' && (
        <label>Door
          <select value={ui.doorPreset} onChange={(e) => ui.set({ doorPreset: Number(e.target.value) })}>
            {DOOR_PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
          </select>
        </label>
      )}
      {ui.tool === 'window' && (
        <label>Window
          <select value={ui.windowPreset} onChange={(e) => ui.set({ windowPreset: Number(e.target.value) })}>
            {WINDOW_PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
          </select>
        </label>
      )}
      {ui.tool === 'light' && (
        <label>Light type
          <select value={ui.lightKind} onChange={(e) => ui.set({ lightKind: e.target.value as typeof ui.lightKind })}>
            {Object.entries(LIGHT_PRESETS).filter(([k]) => k !== 'strip').map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
        </label>
      )}
      {ui.tool === 'electrical' && (
        <label>Point type
          <select value={ui.electricalKind} onChange={(e) => ui.set({ electricalKind: e.target.value })}>
            {Object.entries(ELECTRICAL_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label} ({p.elevation} mm)</option>)}
          </select>
        </label>
      )}
      {ui.tool === 'builtin' && (
        <div className="hint">
          Pick an item in the <b>Carpentry</b> panel on the left, then click in the plan to place it. Near a wall it backs onto the wall
          and faces the room; drag to move (hold Alt for no snapping), R to rotate.{' '}
          {ui.leftPanel !== 'carpentry' && <button onClick={() => ui.set({ leftPanel: 'carpentry' })}>Open Carpentry</button>}
        </div>
      )}
    </div>
  );
}

type SolvedWall = NonNullable<ReturnType<ReturnType<typeof solvePlan>['walls']['get']>>;
const faceLen = (w: SolvedWall, side: 'L' | 'R') => {
  const r = side === 'L' ? w.leftRange : w.rightRange;
  return Math.abs(r[1] - r[0]);
};

/**
 * Set a wall so one of its faces measures the target length (what a homeowner measures with a tape).
 * The far end node moves along the wall. At a square corner the face changes 1:1 with the
 * centre line; at other angles a second correction pass closes the remaining gap.
 */
function setFaceLength(wallId: string, levelId: string, side: 'L' | 'R', target: number) {
  for (let pass = 0; pass < 3; pass++) {
    const project = useProject.getState().project;
    const w = project.walls[wallId];
    const sw = w && solvePlan(project, levelId).walls.get(wallId);
    if (!w || !sw) return;
    const err = target - faceLen(sw, side);
    if (Math.abs(err) < 0.05) return;
    setWallLength(wallId, dist(w.a, w.b) + err);
  }
}

function WallProps({ wall }: { wall: Wall }) {
  const update = useProject((s) => s.update);
  const project = useProject((s) => s.project);
  const solved = useMemo(() => solvePlan(project, wall.levelId).walls.get(wall.id), [project, wall]);
  const set = (p: Partial<Wall>, label = 'Edit wall') => update(label, (d) => void Object.assign(d.walls[wall.id], p), `wall-${wall.id}-${Object.keys(p).join()}`);
  const L = dist(wall.a, wall.b);
  return (
    <div>
      <div className="insp-title">Wall</div>
      <div className="hint">
        Lengths are measured along each face, as you would with a tape on site. Face A and Face B are
        the two sides of the wall (the plan prints each beside its face). Type the one you measured.
      </div>
      {solved && (
        <>
          <Num label="Face A length" value={faceLen(solved, 'L')} onChange={(v) => setFaceLength(wall.id, wall.levelId, 'L', v)} />
          <Num label="Face B length" value={faceLen(solved, 'R')} onChange={(v) => setFaceLength(wall.id, wall.levelId, 'R', v)} />
        </>
      )}
      <Num label="Centre-line length" value={L} onChange={(v) => setWallLength(wall.id, v)} />
      <label>Type
        <select value={wall.type} onChange={(e) => {
          const t = e.target.value as Wall['type'];
          set({ type: t, thickness: WALL_PRESETS[t].thickness, noHack: WALL_PRESETS[t].noHack });
        }}>
          {Object.entries(WALL_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
        </select>
      </label>
      <Num label="Thickness" value={wall.thickness} onChange={(v) => set({ thickness: Math.max(10, v) })} />
      <Num label="Height" value={wall.height} onChange={(v) => set({ height: Math.max(100, v) })} />
      <label>Renovation
        <select value={wall.phase} onChange={(e) => {
          const phase = e.target.value as Wall['phase'];
          if (phase === 'demolish' && wall.noHack && !confirm('This wall is marked as structural (no hacking). HDB does not allow hacking RC / structural walls. Mark it for demolition anyway?')) return;
          set({ phase }, 'Change renovation phase');
        }}>
          <option value="existing">Existing (keep)</option>
          <option value="new">New wall</option>
          <option value="demolish">Hack / demolish</option>
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={wall.noHack} onChange={(e) => set({ noHack: e.target.checked })} /> Structural – do not hack</label>
      {wall.noHack && wall.phase === 'demolish' && <div className="warn">Warning: structural wall marked for hacking.</div>}
      <FaceFeatures wallId={wall.id} side="L" />
      <FaceFeatures wallId={wall.id} side="R" />
    </div>
  );
}

function OpeningProps({ o }: { o: Opening }) {
  const update = useProject((s) => s.update);
  const wall = useProject((s) => s.project.walls[o.wallId]);
  const set = (p: Partial<Opening>) => update('Edit opening', (d) => void Object.assign(d.openings[o.id], p), `op-${o.id}-${Object.keys(p).join()}`);
  const L = wall ? dist(wall.a, wall.b) : 0;
  const fromA = o.offset - o.width / 2;
  const fromB = L - o.offset - o.width / 2;
  return (
    <div>
      <div className="insp-title">{o.kind === 'door' ? 'Door' : o.kind === 'window' ? 'Window' : 'Opening'}</div>
      {o.kind === 'door' && (
        <label>Style
          <select value={o.style} onChange={(e) => set({ style: e.target.value })}>
            <option value="swing">Swing</option><option value="main">Main door</option><option value="double">Double</option>
            <option value="sliding">Sliding</option><option value="pocket">Pocket</option><option value="bifold">Bi-fold</option>
          </select>
        </label>
      )}
      {o.kind === 'window' && (
        <label>Style
          <select value={o.style} onChange={(e) => set({ style: e.target.value })}>
            <option value="casement">Casement</option><option value="sliding">Sliding</option><option value="fixed">Fixed</option><option value="tophung">Top-hung</option>
          </select>
        </label>
      )}
      <Num label="Width" value={o.width} onChange={(v) => set({ width: Math.max(100, Math.min(L - 40, v)) })} />
      <Num label="Height" value={o.height} onChange={(v) => set({ height: Math.max(100, v) })} />
      {o.kind === 'window' && <Num label="Sill height" value={o.sill} onChange={(v) => set({ sill: Math.max(0, v) })} />}
      <Num label="From wall start" value={fromA} onChange={(v) => set({ offset: Math.max(o.width / 2, v + o.width / 2) })} />
      <Num label="From wall end" value={fromB} onChange={(v) => set({ offset: Math.min(L - o.width / 2, L - v - o.width / 2) })} />
      {o.kind === 'door' && (
        <div className="row">
          <button onClick={() => set({ flipX: !o.flipX })}>Flip hinge</button>
          <button onClick={() => set({ flipY: !o.flipY })}>Flip swing</button>
        </div>
      )}
      {o.kind === 'window' && <GlazingEditor o={o} />}
      {o.kind !== 'opening' && <OpeningTreatments openingId={o.id} />}
    </div>
  );
}

function RoomProps({ id }: { id: string }) {
  const update = useProject((s) => s.update);
  const project = useProject((s) => s.project);
  const room = project.rooms[id];
  const falseCeiling = Object.values(project.ceilings).find((c) => c.roomId === id);
  const outline = useMemo(() => roomOutline(findFaces(project, room.levelId), room.seed), [project, room]);
  const set = (p: Partial<typeof room>) => update('Edit room', (d) => void Object.assign(d.rooms[id], p), `room-${id}-${Object.keys(p).join()}`);
  return (
    <div>
      <div className="insp-title">Room</div>
      <label>Name <input value={room.name} onChange={(e) => set({ name: e.target.value })} /></label>
      {outline ? (
        <div className="hint">Floor area {outline.areaM2.toFixed(2)} m² · perimeter {outline.perimeterM.toFixed(2)} m</div>
      ) : (
        <div className="warn">This label is not inside a closed set of walls.</div>
      )}
      <Num label="Ceiling height" value={room.ceilingHeight} onChange={(v) => set({ ceilingHeight: Math.max(1800, v) })} />
      <Num label="Floor level" value={room.floorOffset} onChange={(v) => set({ floorOffset: v })} />
      <SurfaceProps surfaceKey={`room:${id}:floor`} compact />
      <SurfaceProps
        surfaceKey={`room:${id}:ceiling`} compact
        title={falseCeiling ? 'Slab ceiling finish' : 'Ceiling finish'}
        note={falseCeiling?.kind === 'flat' ? 'Hidden above the flat false ceiling; its finish is under Ceiling design.' : falseCeiling ? 'The slab seen beyond the false ceiling. The false ceiling has its own finish under Ceiling design.' : undefined}
      />
      <CeilingDesign roomId={id} />
      <SkirtingEditor roomId={id} />
    </div>
  );
}

function LightProps({ l }: { l: Light }) {
  const update = useProject((s) => s.update);
  const set = (p: Partial<Light>) => update('Edit light', (d) => void Object.assign(d.lights[l.id], p), `light-${l.id}-${Object.keys(p).join()}`);
  const cd = candelaFromLumens(l.lumens * l.dimmer, l.beamAngle);
  return (
    <div>
      <div className="insp-title">Light</div>
      <label>Name <input value={l.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>Type
        <select value={l.kind} onChange={(e) => {
          const kind = e.target.value as Light['kind'];
          const p = LIGHT_PRESETS[kind];
          set({ kind, lumens: p.lumens, beamAngle: p.beamAngle, size: p.size });
        }}>
          {Object.entries(LIGHT_PRESETS).filter(([k]) => k !== 'strip').map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={l.on} onChange={(e) => set({ on: e.target.checked })} /> On</label>
      <Num label="Output" value={l.lumens} onChange={(v) => set({ lumens: Math.max(0, v) })} step={50} unit="lm" />
      <label>Colour temperature {l.cct} K <span className="cct-swatch" style={{ background: cctToHex(l.cct) }} />
        <input type="range" min={2200} max={6500} step={100} value={l.cct} onChange={(e) => set({ cct: Number(e.target.value) })} />
      </label>
      <div className="row chips">
        {[2700, 3000, 4000, 5000, 6500].map((k) => <button key={k} className={l.cct === k ? 'active' : ''} onClick={() => set({ cct: k })}>{k}K</button>)}
      </div>
      <Num label="Beam angle" value={l.beamAngle} onChange={(v) => set({ beamAngle: Math.max(5, Math.min(360, v)) })} step={5} unit="°" />
      <label>Dimmer {Math.round(l.dimmer * 100)}%
        <input type="range" min={0} max={1} step={0.05} value={l.dimmer} onChange={(e) => set({ dimmer: Number(e.target.value) })} />
      </label>
      <Num label="CRI" value={l.cri} onChange={(v) => set({ cri: v })} step={1} unit="Ra" />
      <Num label="Mount height" value={l.elevation ?? 0} onChange={(v) => set({ elevation: v > 0 ? v : undefined })} unit="mm (0 = ceiling)" />
      <Num label="X" value={l.position.x} onChange={(v) => set({ position: { ...l.position, x: v } })} />
      <Num label="Y" value={l.position.y} onChange={(v) => set({ position: { ...l.position, y: v } })} />
      <div className="hint">Peak intensity ≈ {Math.round(cd)} cd · ≈ {Math.round(cd / (2.6 * 2.6))} lux on the floor directly below (2.6 m)</div>
      <label>IES profile
        <input type="file" accept=".ies,.IES" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) set({ ies: await f.text(), iesName: f.name });
        }} />
      </label>
      {l.iesName && <div className="hint">Using {l.iesName} <button onClick={() => set({ ies: undefined, iesName: undefined })}>Remove</button></div>}
    </div>
  );
}

/** Heading for a selected surface: "Wall face A", "Kitchen floor", "Island – top". */
function surfaceTitle(key: string, project: ReturnType<typeof useProject.getState>['project']): string {
  const [kind, , part] = key.split(':');
  if (kind === 'wall') return `Wall face ${part === 'L' ? 'A' : 'B'}`;
  const d = describeKey(key, project);
  return d.charAt(0).toUpperCase() + d.slice(1);
}

/**
 * The finish on one surface, shown as the same tile as in Materials & finishes (image, name
 * below). Changing it is done by clicking another material there, so there is no button here.
 */
function SurfaceProps({ surfaceKey, compact, title, note }: { surfaceKey: string; compact?: boolean; title?: string; note?: string }) {
  const project = useProject((s) => s.project);
  const id = surfaceMaterialId(project, surfaceKey);
  const m = id ? project.materials[id] : undefined;
  const part = surfaceKey.split(':')[2];
  const isWallFace = /^wall:[^:]+:[LR]$/.test(surfaceKey);
  return (
    <div className={compact ? 'section-block' : ''}>
      {compact
        ? <div className="section-title">{title ?? (part === 'ceiling' ? 'Ceiling finish' : part === 'floor' ? 'Floor finish' : 'Finish')}</div>
        : <>
            <div className="insp-title">{surfaceTitle(surfaceKey, project)}</div>
            <div className="section-title">Finish</div>
          </>}
      <div className="mat-grid finish-current">
        <div className="mat-item static" title={m?.name ?? 'Default finish'}>
          <span className="mat-thumb">
            {m ? <MaterialSwatch m={m} size={64} /> : <div className="swatch empty" />}
          </span>
          <span className="mat-name">{m?.name ?? 'Default finish'}</span>
        </div>
      </div>
      {note && <div className="hint">{note}</div>}
      {!compact && <div className="hint">To change it, click a material in Materials &amp; finishes, or drag one onto this surface.</div>}
      {!compact && isWallFace && (
        <FaceFeatures wallId={surfaceKey.split(':')[1]} side={part as 'L' | 'R'} />
      )}
    </div>
  );
}

function ElectricalProps({ id }: { id: string }) {
  const update = useProject((s) => s.update);
  const e = useProject((s) => s.project.electrical[id]);
  const set = (p: Partial<typeof e>) => update('Edit electrical point', (d) => void Object.assign(d.electrical[id], p), `el-${id}-${Object.keys(p).join()}`);
  return (
    <div>
      <div className="insp-title">Electrical point</div>
      <label>Type
        <select value={e.kind} onChange={(ev) => {
          const kind = ev.target.value as ElectricalKind;
          set({ kind, elevation: ELECTRICAL_PRESETS[kind].elevation });
        }}>
          {Object.entries(ELECTRICAL_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
        </select>
      </label>
      <Num label="Height (AFFL)" value={e.elevation} onChange={(v) => set({ elevation: v })} />
      <Num label="Along wall" value={e.offset} onChange={(v) => set({ offset: v })} />
      <label>Side <select value={e.side} onChange={(ev) => set({ side: ev.target.value as 'L' | 'R' })}><option value="L">A</option><option value="R">B</option></select></label>
      <label>Label <input value={e.label} onChange={(ev) => set({ label: ev.target.value })} /></label>
      {e.kind.startsWith('switch') && <SwitchControls id={id} />}
      <div className="hint">Default height source: {ELECTRICAL_PRESETS[e.kind].source}. Confirm with your licensed electrical worker.</div>
    </div>
  );
}

/** Which lights a switch controls (one gang per group in reality; here a simple set). */
function SwitchControls({ id }: { id: string }) {
  const update = useProject((s) => s.update);
  const e = useProject((s) => s.project.electrical[id]);
  const lights = useProject((s) => s.project.lights);
  const toggle = (lightId: string) =>
    update('Switch controls', (d) => {
      const c = d.electrical[id].controls;
      const i = c.indexOf(lightId);
      if (i >= 0) c.splice(i, 1);
      else c.push(lightId);
    });
  const list = Object.values(lights).filter((l) => l.levelId === e.levelId);
  return (
    <div className="switch-controls">
      <div className="section-title">Controls</div>
      {list.length === 0 && <div className="hint">No lights placed yet.</div>}
      {list.map((l) => (
        <label key={l.id} className="check-row">
          <input type="checkbox" checked={e.controls.includes(l.id)} onChange={() => toggle(l.id)} />
          {l.name || l.kind} · {l.lumens} lm · ({Math.round(l.position.x)}, {Math.round(l.position.y)})
        </label>
      ))}
    </div>
  );
}
