// The one dialog shell every pop-up uses, plus askChoice(): an awaitable question
// ("Save changes?" → 'save' | 'discard' | 'cancel') rendered by <DialogHost/> in App.
import { useEffect, useRef, type ReactNode } from 'react';
import { create } from 'zustand';
import { X } from 'lucide-react';

export function Dialog(props: {
  title: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); props.onClose(); } };
    window.addEventListener('keydown', key, true);
    // Focus the primary action (or the dialog) so Enter / Tab work straight away.
    (ref.current?.querySelector<HTMLElement>('.dlg-actions .primary, .dlg-actions .danger-btn') ?? ref.current)?.focus();
    return () => window.removeEventListener('keydown', key, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="dlg-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" className={`dlg dlg-${props.size ?? 'sm'} ${props.className ?? ''}`}>
        <div className="dlg-head">
          {props.icon && <span className="dlg-icon">{props.icon}</span>}
          <div className="dlg-title">{props.title}</div>
          <button className="icon-btn dlg-close" onClick={props.onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {props.children && <div className="dlg-body">{props.children}</div>}
        {props.actions && <div className="dlg-actions">{props.actions}</div>}
      </div>
    </div>
  );
}

export interface Choice {
  id: string;
  label: string;
  kind?: 'primary' | 'danger' | 'default';
}

interface Ask {
  title: string;
  message?: ReactNode;
  icon?: ReactNode;
  choices: Choice[];
  /** Returned when the dialog is dismissed (Esc, ✕, backdrop). */
  cancelId: string;
  resolve: (id: string) => void;
}

const useAsks = create<{ queue: Ask[] }>(() => ({ queue: [] }));

/** Ask the user to pick one of `choices`; resolves with the chosen id. */
export function askChoice(a: Omit<Ask, 'resolve'>): Promise<string> {
  return new Promise((resolve) => useAsks.setState((s) => ({ queue: [...s.queue, { ...a, resolve }] })));
}

export function DialogHost() {
  const ask = useAsks((s) => s.queue[0]);
  if (!ask) return null;
  const done = (id: string) => {
    useAsks.setState((s) => ({ queue: s.queue.slice(1) }));
    ask.resolve(id);
  };
  return (
    <Dialog
      title={ask.title} icon={ask.icon} onClose={() => done(ask.cancelId)}
      actions={ask.choices.map((c) => (
        <button key={c.id} className={c.kind === 'primary' ? 'primary' : c.kind === 'danger' ? 'danger-btn' : ''} onClick={() => done(c.id)}>
          {c.label}
        </button>
      ))}
    >
      {ask.message}
    </Dialog>
  );
}
