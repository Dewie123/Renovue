// Presets panel: store the current design as a preset, switch between presets to compare
// options (same camera by default, so A/B comparisons line up), update, rename, reorder, delete.
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, Columns2, Copy, Layers, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { canCompare, startCompare } from './CompareView';
import { useProject } from '../model/store';
import type { DesignPreset } from '../model/types';
import {
  applyPreset, deletePreset, designUnstored, duplicatePreset, matchingPreset, movePreset, nextPresetName,
  renamePreset, savePreset, updatePreset, type Capture,
} from '../model/designPresets';
import { getViewport } from './Viewport3D';
import { useUI } from './uiStore';
import { askChoice } from './Dialog';
import { toast, toastUndo } from './Toast';
import { ContextMenu } from './MaterialTile';

/** Camera + thumbnail of the 3D view right now (nothing when the 3D view is closed). */
export function captureView(): Capture {
  const vp = getViewport();
  if (!vp) return {};
  const { position, target, fov, ortho } = vp.getCameraState();
  return { camera: { position, target, fov, ortho }, thumbnail: vp.capture() ?? undefined };
}

/**
 * Switch the design to a preset. If the current design isn't stored in any preset, ask first so
 * work is never lost silently. Returns false if the user cancelled.
 */
export async function switchToPreset(id: string): Promise<boolean> {
  const p = useProject.getState().project;
  const target = p.presets.find((x) => x.id === id);
  if (!target) return false;
  if (matchingPreset(p)?.id === id) return true;
  if (designUnstored(p)) {
    const active = p.presets.find((x) => x.id === p.activePresetId);
    const r = await askChoice({
      title: 'Keep your current changes?',
      message: active
        ? <>The design has changed since it was saved as <b>{active.name}</b>. Switching to <b>{target.name}</b> replaces it.</>
        : <>The current design isn't saved as a preset. Switching to <b>{target.name}</b> replaces it.</>,
      choices: [
        { id: 'cancel', label: 'Cancel' },
        { id: 'discard', label: 'Discard changes' },
        ...(active ? [{ id: 'update', label: `Update “${active.name}”` }] : []),
        { id: 'new', label: 'Save as new preset', kind: 'primary' as const },
      ],
      cancelId: 'cancel',
    });
    if (r === 'cancel') return false;
    if (r === 'update' && active) updatePreset(active.id, captureView());
    if (r === 'new') savePreset(nextPresetName(useProject.getState().project), captureView());
  }
  try {
    applyPreset(id);
  } catch (e) {
    toast(`Could not load “${target.name}”: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
  if (useUI.getState().presetCamera && target.camera) getViewport()?.setCameraState(target.camera);
  return true;
}

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString();
}

export function PresetsTab() {
  const project = useProject((s) => s.project);
  const presetCamera = useUI((s) => s.presetCamera);
  const set = useUI((s) => s.set);
  const [naming, setNaming] = useState<string | null>(null);
  const current = matchingPreset(project);
  const modified = !!project.activePresetId && current?.id !== project.activePresetId;

  const create = (name: string) => {
    savePreset(name.trim() || nextPresetName(project), captureView());
    setNaming(null);
  };

  return (
    <div className="presets">
      <p className="hint">
        Save the design as a preset, then switch between presets or compare them side by side. A preset
        stores the layout, finishes, carpentry and light fittings. Camera settings stay the same across
        presets, so options are compared fairly. Presets are saved in the project file.
      </p>
      {naming === null ? (
        <button className="primary block" onClick={() => setNaming(nextPresetName(project))}>
          <Plus size={15} /> Save current design as preset
        </button>
      ) : (
        <form className="preset-new" onSubmit={(e) => { e.preventDefault(); create(naming); }}>
          <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} onFocus={(e) => e.target.select()}
            onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null); }} aria-label="Preset name" />
          <button type="submit" className="primary">Save</button>
        </form>
      )}
      <button
        className="block" disabled={!canCompare(project)} onClick={() => startCompare()}
        title={canCompare(project) ? 'Show the options next to each other in the 3D view, from the same camera' : 'Save at least two presets to compare them'}
      ><Columns2 size={15} /> Compare side by side</button>
      <label className="check preset-opt">
        <input type="checkbox" checked={presetCamera} onChange={(e) => set({ presetCamera: e.target.checked })} />
        Switch the 3D camera with the preset
      </label>

      {project.presets.length === 0 ? (
        <div className="empty-state">
          <Layers size={28} />
          <div>No presets yet</div>
          <p className="hint">Choose some finishes and save them as “Option A”, change things and save “Option B”, then flip between them or compare them side by side.</p>
        </div>
      ) : (
        <div className="preset-list">
          {project.presets.map((pr, i) => (
            <PresetCard
              key={pr.id} pr={pr} index={i} count={project.presets.length}
              active={project.activePresetId === pr.id} matches={current?.id === pr.id} modified={modified && project.activePresetId === pr.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PresetCard({ pr, index, count, active, matches, modified }: {
  pr: DesignPreset; index: number; count: number; active: boolean; matches: boolean; modified: boolean;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(pr.name);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (renaming) inputRef.current?.select(); }, [renaming]);
  const commitName = () => { setRenaming(false); if (name.trim() && name !== pr.name) renamePreset(pr.id, name.trim()); else setName(pr.name); };

  return (
    <div
      className={`preset-card${active ? ' active' : ''}`}
      role="button" tabIndex={0}
      onClick={() => { if (!renaming) void switchToPreset(pr.id); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !renaming) void switchToPreset(pr.id); if (e.key === 'F2') setRenaming(true); }}
      onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}
      title={`Switch to “${pr.name}”`}
    >
      <div className="preset-thumb">
        {pr.thumbnail ? <img src={pr.thumbnail} alt="" draggable={false} /> : <Layers size={22} />}
        {index < 9 && <kbd className="preset-key" title={`Alt+${index + 1}`}>{index + 1}</kbd>}
      </div>
      <div className="preset-info">
        {renaming ? (
          <input
            ref={inputRef} className="preset-rename" value={name} onChange={(e) => setName(e.target.value)}
            onClick={(e) => e.stopPropagation()} onBlur={commitName}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') commitName(); if (e.key === 'Escape') { setName(pr.name); setRenaming(false); } }}
          />
        ) : (
          <div className="preset-name" onDoubleClick={(e) => { e.stopPropagation(); setRenaming(true); }}>{pr.name}</div>
        )}
        <div className="preset-meta">
          {active && matches && <span className="badge on">Showing</span>}
          {modified && <span className="badge warn" title="The design has changed since this preset was saved">Modified</span>}
          <span>Saved {ago(pr.updatedAt)}</span>
        </div>
      </div>
      <button
        className="icon-btn preset-more" aria-label="Preset actions"
        onClick={(e) => { e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 2 }); }}
      ><MoreHorizontal size={16} /></button>
      {menu && (
        // Clicks inside the menu must not reach the card (which would switch preset).
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <ContextMenu
          x={menu.x} y={menu.y} onClose={() => setMenu(null)}
          items={[
            { label: 'Update with current design', icon: <RefreshCw size={14} />, onClick: () => { updatePreset(pr.id, captureView()); toastUndo(`Updated “${pr.name}”`); } },
            { label: 'Go to saved camera', icon: <Camera size={14} />, disabled: !pr.camera || !getViewport(), onClick: () => pr.camera && getViewport()?.setCameraState(pr.camera) },
            { label: 'Rename', icon: <Pencil size={14} />, onClick: () => setRenaming(true) },
            { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => duplicatePreset(pr.id) },
            { label: 'Move up', icon: <ArrowUp size={14} />, disabled: index === 0, onClick: () => movePreset(pr.id, -1) },
            { label: 'Move down', icon: <ArrowDown size={14} />, disabled: index === count - 1, onClick: () => movePreset(pr.id, 1) },
            { sep: true },
            { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => { deletePreset(pr.id); toastUndo(`Deleted preset “${pr.name}”`); } },
          ]}
        />
        </span>
      )}
    </div>
  );
}
