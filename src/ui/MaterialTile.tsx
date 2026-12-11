// One swatch in the materials library: click to apply to the selected surface, drag onto the plan
// or 3D view, hover ✕ to delete, right-click for Apply / Edit / Duplicate / Delete.
import { useEffect, useRef, useState } from 'react';
import type { Material } from '../model/types';
import { useProject } from '../model/store';
import { deleteMaterial, duplicateMaterial, materialUsage, USE_GROUP_LABEL, type UseGroup } from '../model/materialOps';
import { Dialog } from './Dialog';
import { toastUndo } from './Toast';
import { Copy, Paintbrush, Pencil, Trash2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { MaterialSwatch } from './MaterialSwatch';
import { draggedMaterial, MATERIAL_MIME } from './dropTarget';

export function MaterialTile({ m, active, canApply, onApply, onEdit }: {
  m: Material; active: boolean; canApply: boolean; onApply: () => void; onEdit: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  // Unused: delete straight away, with an Undo notice. In use: warn first, listing where.
  const requestDelete = () => {
    if (materialUsage(useProject.getState().project, m.id).length === 0) {
      deleteMaterial(m.id);
      toastUndo(`Deleted “${m.name}”`);
    } else setConfirm(true);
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
          ><X size={12} strokeWidth={2.5} /></button>
        </span>
        <span className="mat-name">{m.name}</span>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x} y={menu.y} onClose={() => setMenu(null)}
          items={[
            { label: 'Apply to selection', icon: <Paintbrush size={14} />, disabled: !canApply, onClick: onApply },
            { label: 'Edit…', icon: <Pencil size={14} />, onClick: onEdit },
            { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => duplicateMaterial(m.id) },
            { sep: true },
            { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: requestDelete },
          ]}
        />
      )}
      {confirm && <DeleteMaterialDialog m={m} onClose={() => setConfirm(false)} />}
    </>
  );
}

type MenuItem = { sep: true } | { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; icon?: ReactNode };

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
          <span className="mi-icon">{it.icon}</span>
          <span className="label">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

const GROUP_ORDER: UseGroup[] = ['surfaces', 'builtins', 'elements', 'defaults'];

/** Confirmation that says exactly what happens to the places the material is used. */
function DeleteMaterialDialog({ m, onClose }: { m: Material; onClose: () => void }) {
  const project = useProject((s) => s.project);
  const uses = materialUsage(project, m.id);
  const total = uses.reduce((n, u) => n + u.count, 0);
  const groups = GROUP_ORDER.map((g) => ({ g, items: uses.filter((u) => u.group === g) })).filter((x) => x.items.length);
  return (
    <Dialog
      title={`Delete “${m.name}”?`} icon={<MaterialSwatch m={m} size={36} />} onClose={onClose} size="sm"
      className="delete-material"
      actions={<>
        <button onClick={onClose}>Cancel</button>
        <button className="danger-btn" onClick={() => {
          deleteMaterial(m.id);
          onClose();
          toastUndo(`Deleted “${m.name}” and removed it from ${total} place${total === 1 ? '' : 's'}`);
        }}>Remove from {total} place{total === 1 ? '' : 's'}</button>
      </>}
    >
      <p className="dlg-lead">
        This finish is in use. Those places will be left with <b>no finish</b> (bare grey in the plan and 3D)
        until you pick a new one. You can undo this.
      </p>
      <div className="use-groups">
        {groups.map(({ g, items }) => (
          <details key={g} className="use-group" open={groups.length <= 2 || g === 'surfaces'}>
            <summary>
              <span>{USE_GROUP_LABEL[g]}</span>
              <span className="count">{items.reduce((n, u) => n + u.count, 0)}</span>
            </summary>
            <ul>{items.map((u, i) => <li key={i}>{u.where}</li>)}</ul>
          </details>
        ))}
      </div>
    </Dialog>
  );
}
