// One swatch in the materials library: click to apply to the selected surface, drag onto the plan
// or 3D view, hover ✕ to delete, right-click for Apply / Edit / Duplicate / Delete.
import { useEffect, useRef, useState } from 'react';
import type { Material } from '../model/types';
import { useProject } from '../model/store';
import { deleteMaterial, duplicateMaterial, materialUsage } from '../model/materialOps';
import { MaterialSwatch } from './MaterialSwatch';
import { draggedMaterial, MATERIAL_MIME } from './dropTarget';

export function MaterialTile({ m, active, canApply, onApply, onEdit }: {
  m: Material; active: boolean; canApply: boolean; onApply: () => void; onEdit: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  // Unused: delete straight away (Ctrl+Z restores). In use: warn first, listing where.
  const requestDelete = () => {
    if (materialUsage(useProject.getState().project, m.id).length === 0) deleteMaterial(m.id);
    else setConfirm(true);
  };
  const size = m.sizeW && m.pattern !== 'none' ? ` · ${m.sizeW}×${m.sizeH} mm` : '';

  return (
    <>
      <div
        className={`mat-item${active ? ' active' : ''}`}
        role="button" tabIndex={0}
        draggable
        onDragStart={(e) => {
          draggedMaterial.id = m.id;
          e.dataTransfer.setData(MATERIAL_MIME, m.id);
          e.dataTransfer.setData('text/plain', m.name);
          e.dataTransfer.effectAllowed = 'copy';
        }}
        onDragEnd={() => { draggedMaterial.id = null; }}
        onClick={onApply}
        onDoubleClick={onEdit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onApply();
          if (e.key === 'Delete' || e.key === 'Backspace') { e.stopPropagation(); requestDelete(); }
        }}
        onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}
        title={`${m.name}${size}\n${canApply ? 'Click to apply · ' : ''}Drag onto the plan or 3D view · Double-click to edit · Right-click for more`}
      >
        <span className="mat-thumb">
          <MaterialSwatch m={m} size={64} />
          <button
            className="mat-del" title="Delete material" aria-label={`Delete ${m.name}`}
            draggable={false}
            onClick={(e) => { e.stopPropagation(); requestDelete(); }}
            onDoubleClick={(e) => e.stopPropagation()}
          >✕</button>
        </span>
        <span className="mat-name">{m.name}</span>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x} y={menu.y} onClose={() => setMenu(null)}
          items={[
            { label: 'Apply to selection', disabled: !canApply, onClick: onApply },
            { label: 'Edit…', onClick: onEdit },
            { label: 'Duplicate', onClick: () => duplicateMaterial(m.id) },
            { sep: true },
            { label: 'Delete', danger: true, onClick: requestDelete },
          ]}
        />
      )}
      {confirm && <DeleteMaterialDialog m={m} onClose={() => setConfirm(false)} />}
    </>
  );
}

type MenuItem = { sep: true } | { label: string; onClick: () => void; disabled?: boolean; danger?: boolean };

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useEffect(() => {
    // Keep the menu on screen.
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ x: Math.min(x, window.innerWidth - r.width - 6), y: Math.min(y, window.innerHeight - r.height - 6) });
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', onClose);
    };
  }, [x, y, onClose]);
  return (
    <div ref={ref} className="ctx-menu" style={{ left: pos.x, top: pos.y }} role="menu">
      {items.map((it, i) => 'sep' in it ? <div key={i} className="menu-sep" /> : (
        <button
          key={i} role="menuitem" className={`menu-item${it.danger ? ' danger' : ''}`} disabled={it.disabled}
          onClick={() => { onClose(); it.onClick(); }}
        >
          <span className="label">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Confirmation that says exactly what happens to the places the material is used. */
function DeleteMaterialDialog({ m, onClose }: { m: Material; onClose: () => void }) {
  const project = useProject((s) => s.project);
  const uses = materialUsage(project, m.id);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal small" role="dialog" aria-label="Delete material">
        <div className="confirm-head">
          <MaterialSwatch m={m} size={44} />
          <div>
            <div className="confirm-title">Delete “{m.name}”?</div>
            <div className="hint">It is in use. Deleting it removes it from these surfaces in the plan and the 3D view; they are left with no finish (bare grey) until you choose a new one.</div>
          </div>
        </div>
        {uses.length > 0 && (
          <ul className="usage-list">
            {uses.slice(0, 8).map((u, i) => <li key={i}>{u.where}</li>)}
            {uses.length > 8 && <li>…and {uses.length - 8} more</li>}
          </ul>
        )}
        <div className="confirm-actions">
          <button onClick={onClose} autoFocus>Cancel</button>
          <button className="danger-btn" onClick={() => { deleteMaterial(m.id); onClose(); }}>Delete and remove from surfaces</button>
        </div>
        <div className="hint">You can undo this with Ctrl+Z.</div>
      </div>
    </div>
  );
}
