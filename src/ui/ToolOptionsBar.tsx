// Settings for the active drawing tool (wall type and thickness, which door, window or electrical
// point), as a small bar floating at the top-left of the plan, next to where the tool is used.
// It appears only while a tool with settings is active; the one-line how-to for every tool is in
// the status bar. (Light and Carpentry are chosen in their own panels.)
import { DOOR_PRESETS, ELECTRICAL_PRESETS, WALL_PRESETS, WINDOW_PRESETS } from '../model/presets';
import { NumberField } from './NumberField';
import { useUI } from './uiStore';

export function ToolOptionsBar() {
  const ui = useUI();
  const t = ui.tool;
  if (t !== 'wall' && t !== 'room' && t !== 'door' && t !== 'window' && t !== 'electrical') return null;
  return (
    <div className="tool-options" role="toolbar" aria-label="Tool settings" onPointerDown={(e) => e.stopPropagation()}>
      {(t === 'wall' || t === 'room') && (
        <>
          <label title="Wall construction (sets a typical thickness)">
            <span>Wall</span>
            <select value={ui.wallType} onChange={(e) => {
              const v = e.target.value as typeof ui.wallType;
              ui.set({ wallType: v, wallThickness: WALL_PRESETS[v].thickness });
            }}>
              {(['rc', 'lightweight', 'drywall', 'brick', 'glass'] as const).map((v) => <option key={v} value={v}>{WALL_PRESETS[v].label}</option>)}
            </select>
          </label>
          <label title="Wall thickness, drawn on the wall's centre line">
            <span>Thickness</span>
            <NumberField value={ui.wallThickness} step={10} min={10} onCommit={(v) => ui.set({ wallThickness: Math.max(10, v) })} />
            <span className="unit">mm</span>
          </label>
        </>
      )}
      {t === 'door' && (
        <label><span>Door</span>
          <select value={ui.doorPreset} onChange={(e) => ui.set({ doorPreset: Number(e.target.value) })}>
            {DOOR_PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
          </select>
        </label>
      )}
      {t === 'window' && (
        <label><span>Window</span>
          <select value={ui.windowPreset} onChange={(e) => ui.set({ windowPreset: Number(e.target.value) })}>
            {WINDOW_PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
          </select>
        </label>
      )}
      {t === 'electrical' && (
        <label><span>Point</span>
          <select value={ui.electricalKind} onChange={(e) => ui.set({ electricalKind: e.target.value })}>
            {Object.entries(ELECTRICAL_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label} ({p.elevation} mm)</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
