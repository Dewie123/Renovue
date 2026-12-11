// Brief notices at the bottom of the window, optionally with one action (usually Undo).
import { useEffect } from 'react';
import { create } from 'zustand';
import { X } from 'lucide-react';
import { useProject } from '../model/store';

interface Toast {
  id: number;
  message: string;
  action?: { label: string; onClick: () => void };
  ms: number;
}

const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }));
let nextId = 1;

export function toast(message: string, opts: { action?: Toast['action']; ms?: number } = {}) {
  const t: Toast = { id: nextId++, message, action: opts.action, ms: opts.ms ?? 6000 };
  useToasts.setState((s) => ({ list: [...s.list.slice(-2), t] }));
  return t.id;
}

const dismiss = (id: number) => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) }));

/**
 * A notice with Undo for an action that just made one undo step. Undo only fires if that step
 * is still the latest (nothing else happened since), so it can never undo something else.
 */
export function toastUndo(message: string) {
  const depth = useProject.getState().past.length;
  toast(message, {
    action: {
      label: 'Undo',
      onClick: () => { if (useProject.getState().past.length === depth) useProject.getState().undo(); },
    },
  });
}

function ToastItem({ t }: { t: Toast }) {
  useEffect(() => {
    if (t.ms <= 0) return; // ms 0: stays until dismissed or acted on
    const h = window.setTimeout(() => dismiss(t.id), t.ms);
    return () => window.clearTimeout(h);
  }, [t]);
  return (
    <div className="toast" role="status">
      <span className="toast-msg">{t.message}</span>
      {t.action && (
        <button className="toast-action" onClick={() => { t.action!.onClick(); dismiss(t.id); }}>{t.action.label}</button>
      )}
      <button className="icon-btn toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}><X size={14} /></button>
    </div>
  );
}

export function ToastHost() {
  const list = useToasts((s) => s.list);
  return <div className="toasts">{list.map((t) => <ToastItem key={t.id} t={t} />)}</div>;
}
