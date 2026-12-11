// "Also apply to other options": presets are independent designs, so fixing a wall in Option B
// leaves Option A as it was. When the open preset's walls, doors / windows or rooms differ from
// when it was opened (and from the other presets), a small bar over the views offers to copy
// those changes into the presets you tick, or to keep them in this one only.
import { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { useProject } from '../model/store';
import { activePreset, describeLayoutChanges, pendingLayoutChanges } from '../model/workspace';
import { applyLayoutToPresets, keepLayoutHere } from '../model/designPresets';
import { Dialog } from './Dialog';
import { toastUndo } from './Toast';

export function LayoutSyncBar() {
  const project = useProject((s) => s.project);
  const previewing = useProject((s) => !!s.preview);
  const changes = useMemo(() => pendingLayoutChanges(project), [project]);
  const [open, setOpen] = useState(false);
  const active = activePreset(project);
  if (previewing || !changes.length || !active) return null;
  const others = project.presets.filter((x) => x.id !== active.id);
  return (
    <>
      <div className="layout-sync" role="status">
        <span>
          Changed in <b>{active.name}</b> only: {describeLayoutChanges(changes)}.
        </span>
        <button className="primary" onClick={() => setOpen(true)}><Copy size={13} /> Also apply to other options…</button>
        <button onClick={() => keepLayoutHere(changes)} title={`Keep this change in ${active.name} only and stop asking`}>Keep in {active.name} only</button>
      </div>
      {open && (
        <ApplyDialog
          others={others.map((o) => ({ id: o.id, name: o.name }))}
          onClose={() => setOpen(false)}
          onApply={(ids) => {
            applyLayoutToPresets(changes, ids);
            setOpen(false);
            toastUndo(`Layout change copied to ${ids.length} option${ids.length === 1 ? '' : 's'}`);
          }}
        />
      )}
    </>
  );
}

function ApplyDialog({ others, onClose, onApply }: {
  others: { id: string; name: string }[]; onClose: () => void; onApply: (ids: string[]) => void;
}) {
  const [picked, setPicked] = useState(() => new Set(others.map((o) => o.id)));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Dialog
      title="Apply the layout change to other options" onClose={onClose}
      actions={<>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!picked.size} onClick={() => onApply([...picked])}>Apply</button>
      </>}
    >
      <p className="hint">The changed walls, doors, windows and rooms are copied as they are now. Finishes, carpentry and lights in those options are not touched.</p>
      {others.map((o) => (
        <label key={o.id} className="check">
          <input type="checkbox" checked={picked.has(o.id)} onChange={() => toggle(o.id)} /> {o.name}
        </label>
      ))}
    </Dialog>
  );
}
