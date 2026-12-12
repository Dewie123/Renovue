// Presets panel: the independent designs ("options") in this workspace. You always work inside
// one, like a tab: edits go straight into it and switching keeps them. File > Save saves them all.
// New options start as a copy of the open one. Compare shows them side by side.
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, Columns2, Copy, Image, Layers, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { canCompare, startCompare } from './CompareView';
import { useProject } from '../model/store';
import type { DesignPreset } from '../model/types';
import {
  deletePreset, duplicatePreset, movePreset, newPreset, nextPresetName, openPreset, renamePreset, setPresetView, type Capture,
} from '../model/designPresets';
import { canon } from '../model/workspace';
import { getViewport } from './Viewport3D';
import { useUI } from './uiStore';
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
 * Open a preset. The one being left keeps its changes (and a picture of the 3D view for its
 * card), so there is nothing to ask. Returns false if the preset couldn't be opened.
 */
export async function switchToPreset(id: string): Promise<boolean> {
  const p = useProject.getState().project;
  const target = p.presets.find((x) => x.id === id);
  if (!target) return false;
  if (p.activePresetId === id) return true;
  // Options of one home are compared from the same spot, so the camera stays put unless asked.
  // A different home (other walls) is another matter: the spot may be inside one of its walls.
  const otherHome = canon((target.design as { walls?: unknown }).walls) !== canon(p.walls);
  try {
    openPreset(id, captureView());
  } catch (e) {
    toast(`Could not open “${target.name}”: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
  if ((useUI.getState().presetCamera || otherHome) && target.camera) {
    getViewport()?.setCameraState(target.camera);
    // A camera saved inside the rooms was looking at a ceiling: show them, or it stares at open sky.
    if (otherHome && target.camera.position[1] < 2.4 && useUI.getState().hideCeilings) useUI.getState().set({ hideCeilings: false });
  }
  return true;
}

export function PresetsTab() {
  const project = useProject((s) => s.project);
  const presetCamera = useUI((s) => s.presetCamera);
  const set = useUI((s) => s.set);
  const [naming, setNaming] = useState<string | null>(null);

  const create = (name: string) => {
    newPreset(name.trim() || nextPresetName(project), captureView());
    setNaming(null);
  };

  return (
    <div className="presets">
      <p className="hint">
        Each preset is a complete design of its own: plan, finishes, carpentry and lights. You are always
        working in one of them, and your changes stay in it when you switch. <b>File › Save</b> saves every preset
        in the project file.
      </p>
      {naming === null ? (
        <button className="primary block" onClick={() => setNaming(nextPresetName(project))} title="A new preset that starts as a copy of the one you're in">
          <Plus size={15} /> New option from this one
        </button>
      ) : (
        <form className="preset-new" onSubmit={(e) => { e.preventDefault(); create(naming); }}>
          <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} onFocus={(e) => e.target.select()}
            onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null); }} aria-label="Option name" />
          <button type="submit" className="primary">Create</button>
        </form>
      )}
      <button
        className="block" data-tour="compare" disabled={!canCompare(project)} onClick={() => startCompare()}
        title={canCompare(project) ? 'Show the options next to each other, from the same camera' : 'Make a second option to compare them'}
      ><Columns2 size={15} /> Compare side by side</button>
      <label className="check preset-opt">
        <input type="checkbox" checked={presetCamera} onChange={(e) => set({ presetCamera: e.target.checked })} />
        Switch the 3D camera with the preset
      </label>

      <div className="preset-list">
        {project.presets.map((pr, i) => (
          <PresetCard key={pr.id} pr={pr} index={i} count={project.presets.length} active={project.activePresetId === pr.id} />
        ))}
      </div>
      {project.presets.length === 1 && (
        <div className="empty-state">
          <Layers size={24} />
          <p className="hint">Want to try another idea? <b>New option from this one</b> makes a copy to change freely, then flip between them or compare them side by side.</p>
        </div>
      )}
    </div>
  );
}

function PresetCard({ pr, index, count, active }: { pr: DesignPreset; index: number; count: number; active: boolean }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(pr.name);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (renaming) inputRef.current?.select(); }, [renaming]);
  useEffect(() => { if (!renaming) setName(pr.name); }, [pr.name, renaming]);
  const commitName = () => { setRenaming(false); if (name.trim() && name !== pr.name) renamePreset(pr.id, name.trim()); else setName(pr.name); };

  return (
    <div
      className={`preset-card${active ? ' active' : ''}`}
      role="button" tabIndex={0} aria-current={active}
      onClick={() => { if (!renaming) void switchToPreset(pr.id); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !renaming) void switchToPreset(pr.id); if (e.key === 'F2') setRenaming(true); }}
      onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}
      title={active ? `You are working in “${pr.name}”` : `Switch to “${pr.name}”`}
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
          {active && <span className="badge on">Editing</span>}
        </div>
      </div>
      <button
        className="icon-btn preset-more" aria-label="Option actions"
        onClick={(e) => { e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 2 }); }}
      ><MoreHorizontal size={16} /></button>
      {menu && (
        // Clicks inside the menu must not reach the card (which would switch preset).
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <ContextMenu
          x={menu.x} y={menu.y} onClose={() => setMenu(null)}
          items={[
            ...(active ? [{ label: 'Update picture from 3D view', icon: <Image size={14} />, disabled: !getViewport(), onClick: () => setPresetView(captureView()) }] : []),
            { label: 'Go to saved camera', icon: <Camera size={14} />, disabled: !pr.camera || !getViewport(), onClick: () => pr.camera && getViewport()?.setCameraState(pr.camera) },
            { label: 'Rename', icon: <Pencil size={14} />, onClick: () => setRenaming(true) },
            { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => duplicatePreset(pr.id) },
            { label: 'Move up', icon: <ArrowUp size={14} />, disabled: index === 0, onClick: () => movePreset(pr.id, -1) },
            { label: 'Move down', icon: <ArrowDown size={14} />, disabled: index === count - 1, onClick: () => movePreset(pr.id, 1) },
            { sep: true },
            {
              label: 'Delete', icon: <Trash2 size={14} />, danger: true, disabled: count < 2,
              onClick: () => { if (deletePreset(pr.id)) toastUndo(`Deleted “${pr.name}”`); },
            },
          ]}
        />
        </span>
      )}
    </div>
  );
}
